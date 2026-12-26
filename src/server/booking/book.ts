// The booking by the customer (R28, R64, R65, R82, R100). The rest of it is in reserve.ts.
import { and, count, eq, exists, gt, isNull, sql } from "drizzle-orm";
import { findAccess } from "../customer/access";
import type { Visit } from "../demo/limit";
import { appointment, appointmentEvent } from "../db/business-schema";
import { readByHash } from "./appointment";
import type { Customer } from "./customer";
import { hashLinkCode, isLinkCode, newLinkCode } from "./link-code";
import type { Database, Reader } from "./offer";
import {
  reserve,
  type Asked,
  type Booked,
  type Disconnected,
  type Reservation,
  type ReservationRefusal,
} from "./reserve";

const maxFutureAppointments = 2; // R28

export type BookingInput = Reservation & {
  code: string; // made by newLinkCode() when the form was shown
  accessToken?: unknown; // the value of the cookie, when there is one
  connected?: boolean; // the form was shown to someone connected to an account
};

type TooMany = { status: "too_many" };
// The code is malformed, or it belongs to another appointment or to one already canceled.
// The new one is for the next try
type NewCode = { status: "new_code"; code: string };
export type BookingResult = Booked | ReservationRefusal | TooMany | NewCode | Disconnected;

const anotherCode = (): NewCode => ({ status: "new_code", code: newLinkCode() });

export async function book(
  db: Database,
  input: BookingInput,
  now: Date,
  visit?: Visit,
): Promise<BookingResult> {
  if (!isLinkCode(input.code)) return anotherCode();
  const cancelTokenHash = hashLinkCode(input.code);
  const token = input.accessToken;
  const access = await findAccess(db, token, now);
  const account = access?.kind === "account" ? access : null;
  if (!account && input.connected) return { status: "disconnected" };
  // R100: whoever is connected books with the phone of the account, whatever the form says
  const asked = account
    ? { ...input, customer: { ...input.customer, phone: account.phone } }
    : input;

  return reserve<TooMany | NewCode | Disconnected>(db, asked, now, {
    cancelTokenHash,
    creator: { actor: "customer" },
    visit: visit && { from: visit, kind: "booking" },
    findRepeated: (tx, repeated) => findRepeated(tx, cancelTokenHash, repeated),
    refuse: async (tx, customer) => {
      if (account) {
        // Again, now that the phone is locked: nobody moves or deletes the account meanwhile
        const still = await findAccess(tx, token, now);
        if (still?.kind !== "account" || still.phone !== customer.phone) {
          return { status: "disconnected" };
        }
      }
      return refuseTooMany(tx, customer, now);
    },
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
  // R28, counted under the lock of the phone: without it, simultaneous requests with different
  // barbers would all count the same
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
