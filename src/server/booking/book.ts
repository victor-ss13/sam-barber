// The booking (R3, R5, R20, R25, R28, R62 to R65).
import { and, count, eq, gt, sql } from "drizzle-orm";
import {
  appointment,
  appointmentEvent,
  barber,
  notification,
  service,
} from "../db/business-schema";
import { databaseRefusal, withoutDetails } from "../db/errors";
import { isId } from "../input";
import { readByHash, type PublicAppointment } from "./appointment";
import { isDate, isShortNotice, isSlotTime, weekdayOf } from "./calendar";
import { parseCustomer, type CustomerErrors, type CustomerInput } from "./customer";
import { freeTimes } from "./free-times";
import { hashLinkCode, isLinkCode, newLinkCode } from "./link-code";
import {
  findBarberHours,
  findBusyTimes,
  instantOf,
  type Database,
  type OfferedService,
} from "./offer";

const maxFutureAppointments = 2; // R28

export type BookingInput = {
  code: string; // made by newLinkCode() when the form was shown
  serviceId: string;
  barberId: string;
  date: string;
  time: string;
  customer: CustomerInput;
  // What the summary said. A difference asks for another confirmation (R63 and R20)
  seen: { priceCents: number; durationMinutes: number; shortNotice: boolean };
};

export type BookingResult =
  | { status: "booked"; appointment: PublicAppointment }
  | { status: "invalid"; errors: CustomerErrors }
  | { status: "service_unavailable" }
  | { status: "barber_unavailable" }
  | { status: "time_unavailable" } // out of the working hours, of the period or already started
  | { status: "time_taken" }
  | { status: "service_changed"; service: OfferedService }
  | { status: "short_notice" }
  | { status: "too_many" }
  // The code is malformed, or it belongs to another appointment or to one already canceled.
  // The new one is for the next try
  | { status: "new_code"; code: string };

export async function book(db: Database, input: BookingInput, now: Date): Promise<BookingResult> {
  const { serviceId, barberId, date, time, seen } = input;
  // The checks that need no database come before any lock
  if (!isLinkCode(input.code)) return { status: "new_code", code: newLinkCode() };
  if (!isId(serviceId)) return { status: "service_unavailable" };
  if (!isId(barberId)) return { status: "barber_unavailable" };
  if (!isDate(date) || !isSlotTime(time)) return { status: "time_unavailable" };
  const parsed = parseCustomer(input.customer);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  const { customer } = parsed;
  const cancelTokenHash = hashLinkCode(input.code);

  try {
    // Every return before the first insert ends a transaction that wrote nothing.
    // The locks are always taken in this order, barber, service, phone, and last until the end.
    return await db.transaction(async (tx): Promise<BookingResult> => {
      // 1. Bookings of one barber form a queue here. It also waits for whoever is deactivating
      // the barber or changing the hours: both lock this same row
      const [locked] = await tx
        .select({ id: barber.id })
        .from(barber)
        .where(eq(barber.id, barberId))
        .for("update");
      if (!locked) return { status: "barber_unavailable" };

      const startsAt = await instantOf(tx, date, time);

      // R64, before the free time: whoever lost the answer must not read that the time is taken
      const existing = await readByHash(tx, cancelTokenHash);
      if (existing) {
        const { identity, view } = existing;
        const same =
          identity.barberId === locked.id &&
          identity.serviceId === serviceId.toLowerCase() &&
          identity.startsAt.getTime() === startsAt.getTime() &&
          identity.phone === customer.phone &&
          view.status === "scheduled"; // a canceled one must not be confirmed again
        return same
          ? { status: "booked", appointment: view }
          : { status: "new_code", code: newLinkCode() };
      }

      // 2. FOR SHARE: price and duration cannot change until the end, and bookings of other
      // barbers with this service do not wait
      const [offered] = await tx
        .select({
          id: service.id,
          name: service.name,
          durationMinutes: service.durationMinutes,
          priceCents: service.priceCents,
        })
        .from(service)
        .where(and(eq(service.id, serviceId), eq(service.active, true)))
        .for("share");
      if (!offered) return { status: "service_unavailable" };

      // R62
      const hours = await findBarberHours(tx, barberId);
      if (!hours) return { status: "barber_unavailable" };
      const { durationMinutes, priceCents } = offered;
      const day = { periods: hours.periodsOf(weekdayOf(date)), durationMinutes, date, now };
      if (!freeTimes({ ...day, busy: [] }).includes(time)) return { status: "time_unavailable" };
      const busy = (await findBusyTimes(tx, barberId, now))(date);
      if (!freeTimes({ ...day, busy }).includes(time)) return { status: "time_taken" };

      // R63
      if (seen.priceCents !== priceCents || seen.durationMinutes !== durationMinutes) {
        return { status: "service_changed", service: offered };
      }
      // R20: the 2 hours may have passed while the form was open
      if (isShortNotice(startsAt, now) && !seen.shortNotice) return { status: "short_notice" };

      // 3. R28. There is no row to lock for a phone, so the lock is on a number made from it.
      // Without it, simultaneous requests with different barbers would all count the same
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`booking-phone:${customer.phone}`}, 0))`,
      );
      // 4. R65
      const [{ future }] = await tx
        .select({ future: count() })
        .from(appointment)
        .where(
          and(
            eq(appointment.customerPhone, customer.phone),
            eq(appointment.status, "scheduled"),
            gt(appointment.startsAt, now),
          ),
        );
      if (future >= maxFutureAppointments) return { status: "too_many" };

      // 5. All or nothing: a failure in any insert undoes the ones before it
      const [{ id }] = await tx
        .insert(appointment)
        .values({
          barberId,
          serviceId,
          serviceName: offered.name,
          priceCents,
          startsAt,
          endsAt: new Date(startsAt.getTime() + durationMinutes * 60_000),
          customerFirstName: customer.firstName,
          customerLastName: customer.lastName,
          customerPhone: customer.phone,
          customerEmail: customer.email,
          cancelTokenHash,
        })
        .returning({ id: appointment.id });
      await tx
        .insert(appointmentEvent)
        .values({ appointmentId: id, toStatus: "scheduled", actor: "customer" });
      const channels = customer.email ? (["whatsapp", "email"] as const) : (["whatsapp"] as const);
      await tx.insert(notification).values(
        channels.map((channel) => ({
          appointmentId: id,
          channel,
          kind: "booked" as const,
          status: "simulated" as const, // R32
        })),
      );

      // The same reading of a repeated submission, so that both answers are equal
      return { status: "booked", appointment: (await readByHash(tx, cancelTokenHash))!.view };
    });
  } catch (error) {
    const { code, constraint } = databaseRefusal(error);
    // The database has the last word, whatever the checks above concluded
    if (code === "23P01" && constraint === "appointment_barber_overlap") {
      return { status: "time_taken" };
    }
    // The same code at the same instant with another barber, who has another queue
    if (code === "23505" && constraint === "appointment_cancel_token_hash_unique") {
      return { status: "new_code", code: newLinkCode() };
    }
    // The detail of a refusal carries the whole row, with name and phone
    throw withoutDetails(error);
  }
}
