// The booking by the customer (R28, R64, R65, R82). The rest of it is in reserve.ts.
import { and, count, eq, exists, gt, isNull, sql } from "drizzle-orm";
import { appointment, appointmentEvent } from "../db/business-schema";
import { readByHash } from "./appointment";
import type { Customer } from "./customer";
import { hashLinkCode, isLinkCode, newLinkCode } from "./link-code";
import type { Database, Reader } from "./offer";
import {
  reserve,
  type Asked,
  type Booked,
  type Reservation,
  type ReservationRefusal,
} from "./reserve";

const maxFutureAppointments = 2; // R28

export type BookingInput = Reservation & {
  code: string; // made by newLinkCode() when the form was shown
};

type TooMany = { status: "too_many" };
// The code is malformed, or it belongs to another appointment or to one already canceled.
// The new one is for the next try
type NewCode = { status: "new_code"; code: string };
export type BookingResult = Booked | ReservationRefusal | TooMany | NewCode;

const anotherCode = (): NewCode => ({ status: "new_code", code: newLinkCode() });

export async function book(db: Database, input: BookingInput, now: Date): Promise<BookingResult> {
  if (!isLinkCode(input.code)) return anotherCode();
  const cancelTokenHash = hashLinkCode(input.code);
  return reserve<TooMany | NewCode>(db, input, now, {
    cancelTokenHash,
    creator: { actor: "customer" },
    findRepeated: (tx, asked) => findRepeated(tx, cancelTokenHash, asked),
    refuse: (tx, customer) => refuseTooMany(tx, customer, now),
    // The same code at the same instant with another barber, who has another queue
    hashTaken: anotherCode,
  });
}

async function findRepeated(tx: Reader, hash: string, asked: Asked) {
  const existing = await readByHash(tx, hash);
  if (!existing) return null;
  const { identity, view } = existing;
  const same =
    identity.barberId === asked.barberId &&
    identity.serviceId === asked.serviceId &&
    identity.startsAt.getTime() === asked.startsAt.getTime() &&
    identity.phone === asked.customer.phone &&
    view.status === "scheduled"; // a canceled one must not be confirmed again
  return same ? { status: "booked" as const, appointment: view } : anotherCode();
}

async function refuseTooMany(tx: Reader, { phone }: Customer, now: Date): Promise<TooMany | null> {
  // R28. There is no row to lock for a phone, so the lock is on a number made from it.
  // Without it, simultaneous requests with different barbers would all count the same
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`booking-phone:${phone}`}, 0))`,
  );
  // R65 and R82: who booked is in the event of the creation, the one without a state before it
  const [{ future }] = await tx
    .select({ future: count() })
    .from(appointment)
    .where(
      and(
        eq(appointment.customerPhone, phone),
        eq(appointment.status, "scheduled"),
        gt(appointment.startsAt, now),
        exists(
          tx
            .select({ one: sql`1` })
            .from(appointmentEvent)
            .where(
              and(
                eq(appointmentEvent.appointmentId, appointment.id),
                isNull(appointmentEvent.fromStatus),
                eq(appointmentEvent.actor, "customer"),
              ),
            ),
        ),
      ),
    );
  return future >= maxFutureAppointments ? { status: "too_many" } : null;
}
