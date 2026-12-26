// The part of a booking that does not depend on who books: locks, working hours, free time, R20,
// R63 and the writing (R3, R5, R25, R62). book.ts is the customer, and staff-booking.ts the staff.
import { and, eq } from "drizzle-orm";
import type { Viewer } from "../auth/viewer";
import {
  appointment,
  appointmentEvent,
  barber,
  customerAccount,
  notification,
  service,
} from "../db/business-schema";
import { databaseRefusal, withoutDetails } from "../db/errors";
import { countVisit, type Visit } from "../demo/limit";
import { isId } from "../input";
import { readById, type PublicAppointment } from "./appointment";
import { isDate, isShortNotice, isSlotTime, weekdayOf } from "./calendar";
import { parseCustomer, type Customer, type CustomerErrors, type CustomerInput } from "./customer";
import { freeTimes } from "./free-times";
import { lockPhones } from "./locks";
import {
  findBarberHours,
  findBusyTimes,
  findTimeOff,
  instantOf,
  type Database,
  type OfferedService,
  type Reader,
} from "./offer";

export type Reservation = {
  serviceId: string;
  barberId: string;
  date: string;
  time: string;
  customer: CustomerInput;
  // What the summary said. A difference asks for another confirmation (R63 and R20)
  seen: { priceCents: number; durationMinutes: number; shortNotice: boolean };
};

export type Booked = { status: "booked"; appointment: PublicAppointment };
export type ReservationRefusal =
  | { status: "invalid"; errors: CustomerErrors }
  | { status: "service_unavailable" }
  | { status: "barber_unavailable" }
  | { status: "time_unavailable" } // out of the working hours, of the period or already started
  | { status: "time_taken" }
  | { status: "visitor_limit" } // R108
  | { status: "service_changed"; service: OfferedService }
  | { status: "short_notice" };
// The one who was connected when the form was shown is not anymore (R100)
export type Disconnected = { status: "disconnected" };

// What was asked, already checked, for the search of a repeated submission
export type Asked = { serviceId: string; barberId: string; startsAt: Date; customer: Customer };

// Where the two ways of booking differ. "Extra" is an answer that only one of them has
type Way<Extra> = {
  cancelTokenHash: string;
  creator: { actor: "customer" } | { actor: Viewer["role"]; userId: string };
  // R64: the answer of a submission that was already made, or null. The barber is locked
  findRepeated: (tx: Reader, asked: Asked) => Promise<Booked | Extra | null>;
  // R108: given when this booking counts for the visitor of the demo
  visit?: { from: Visit; kind: "booking" | "staff_booking" };
  // The last check before writing, with the phone locked
  refuse?: (tx: Reader, customer: Customer) => Promise<Extra | null>;
  // Another booking took this same hash at the same instant
  hashTaken?: () => Extra;
};

export async function reserve<Extra = never>(
  db: Database,
  { serviceId, barberId, date, time, seen, ...input }: Reservation,
  now: Date,
  { cancelTokenHash, creator, findRepeated, visit, refuse, hashTaken }: Way<Extra>,
): Promise<Booked | ReservationRefusal | Extra> {
  // The checks that need no database come before any lock
  if (!isId(serviceId)) return { status: "service_unavailable" };
  if (!isId(barberId)) return { status: "barber_unavailable" };
  if (!isDate(date) || !isSlotTime(time)) return { status: "time_unavailable" };
  const parsed = parseCustomer(input.customer);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  const { customer } = parsed;

  try {
    // Every return before the first insert ends a transaction that wrote nothing.
    // The locks are taken in the order of locks.ts, and last until the end.
    return await db.transaction(async (tx): Promise<Booked | ReservationRefusal | Extra> => {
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
      const repeated = await findRepeated(tx, {
        serviceId: serviceId.toLowerCase(),
        barberId: locked.id,
        startsAt,
        customer,
      });
      if (repeated) return repeated;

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
      // R90: a time off is "not available", and not "just taken": the customer does not learn of it
      const off = (await findTimeOff(tx, barberId, now))(date);
      if (!freeTimes({ ...day, busy: off }).includes(time)) return { status: "time_unavailable" };
      const busy = [...off, ...(await findBusyTimes(tx, barberId, now))(date)];
      if (!freeTimes({ ...day, busy }).includes(time)) return { status: "time_taken" };

      // R63
      if (seen.priceCents !== priceCents || seen.durationMinutes !== durationMinutes) {
        return { status: "service_changed", service: offered };
      }
      // R20: the 2 hours may have passed while the form was open
      if (isShortNotice(startsAt, now) && !seen.shortNotice) return { status: "short_notice" };

      // 3. The phone, then the account that has it
      await lockPhones(tx, customer.phone);
      const refused = await refuse?.(tx, customer);
      if (refused) return refused;
      // R98: whoever books, the account of the phone receives the appointment
      const [account] = await tx
        .select({ id: customerAccount.id })
        .from(customerAccount)
        .where(eq(customerAccount.phone, customer.phone))
        .for("share");
      // Last, after everything that may refuse: what is not booked does not count
      if (visit && !(await countVisit(tx, visit.from, visit.kind, now))) {
        return { status: "visitor_limit" };
      }

      // All or nothing: a failure in any insert undoes the ones before it
      const [{ id }] = await tx
        .insert(appointment)
        .values({
          barberId,
          serviceId,
          customerAccountId: account?.id,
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
        .values({ appointmentId: id, toStatus: "scheduled", ...creator });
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
      return { status: "booked", appointment: (await readById(tx, id))! };
    });
  } catch (error) {
    const { code, constraint } = databaseRefusal(error);
    // The database has the last word, whatever the checks above concluded
    if (code === "23P01" && constraint === "appointment_barber_overlap") {
      return { status: "time_taken" };
    }
    if (code === "23505" && constraint === "appointment_cancel_token_hash_unique" && hashTaken) {
      return hashTaken();
    }
    // The detail of a refusal carries the whole row, with name and phone
    throw withoutDetails(error);
  }
}
