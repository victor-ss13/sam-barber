// The booking by the staff (R9, R15, R64, R81 to R83). The rest of it is in reserve.ts.
import { and, eq, exists, isNull, sql } from "drizzle-orm";
import type { Viewer } from "../auth/viewer";
import type { Visit } from "../demo/limit";
import { appointment, appointmentEvent } from "../db/business-schema";
import { readById } from "./appointment";
import { hashLinkCode, newLinkCode } from "./link-code";
import { findChosenTime, findFreeTimes, type Database, type Reader } from "./offer";
import {
  reserve,
  type Asked,
  type Booked,
  type Reservation,
  type ReservationRefusal,
} from "./reserve";

export type StaffBookingResult = Booked | ReservationRefusal;

// R15 and R81: a barber has no choice to make, so what the browser says is not even checked. Only
// the admin chooses, and the id is still untrusted after this. Everything below goes through here
const barberFor = (viewer: Viewer, asked: string) =>
  viewer.role === "barber" ? viewer.barberId : asked;

// The same times of the public site (R81)
type Choice<Find extends typeof findFreeTimes | typeof findChosenTime> = Parameters<Find>[1];
export const findStaffFreeTimes = (
  db: Database,
  viewer: Viewer,
  choice: Choice<typeof findFreeTimes>,
) => findFreeTimes(db, { ...choice, barberId: barberFor(viewer, choice.barberId) });
export const findStaffChosenTime = (
  db: Database,
  viewer: Viewer,
  choice: Choice<typeof findChosenTime>,
) => findChosenTime(db, { ...choice, barberId: barberFor(viewer, choice.barberId) });

export function bookByStaff(
  db: Database,
  viewer: Viewer,
  input: Reservation,
  now: Date,
  visit?: Visit,
): Promise<StaffBookingResult> {
  // R108: the real admin has no limit
  const counted = viewer.role !== "admin" || viewer.demo;
  return reserve<never>(db, { ...input, barberId: barberFor(viewer, input.barberId) }, now, {
    // R83: the code ends here, and only its hash goes on. When there is a real message to send
    // (R32), it has to be put together in this file, never in the action or in the screen
    cancelTokenHash: hashLinkCode(newLinkCode()),
    creator: { actor: viewer.role, userId: viewer.userId },
    visit: visit && counted ? { from: visit, kind: "staff_booking" } : undefined,
    findRepeated: (tx, asked) => findRepeated(tx, viewer, asked),
    // R82: no limit, so there is no other check
  });
}

// R64 without the code, which the browser does not have: the same person asking for exactly the
// same thing. The lock on the barber makes simultaneous requests come here one at a time. Anything
// different finds nothing, and is only told that the time is taken
const whereRepeated = (tx: Reader, { userId }: Viewer, asked: Asked) =>
  and(
    eq(appointment.barberId, asked.barberId),
    eq(appointment.startsAt, asked.startsAt),
    eq(appointment.serviceId, asked.serviceId),
    eq(appointment.status, "scheduled"),
    eq(appointment.customerFirstName, asked.customer.firstName),
    eq(appointment.customerLastName, asked.customer.lastName),
    eq(appointment.customerPhone, asked.customer.phone),
    asked.customer.email === null
      ? isNull(appointment.customerEmail)
      : eq(appointment.customerEmail, asked.customer.email),
    exists(
      tx
        .select({ one: sql`1` })
        .from(appointmentEvent)
        .where(
          and(
            eq(appointmentEvent.appointmentId, appointment.id),
            isNull(appointmentEvent.fromStatus), // the creation
            eq(appointmentEvent.userId, userId),
          ),
        ),
    ),
  );

async function findRepeated(tx: Reader, viewer: Viewer, asked: Asked): Promise<Booked | null> {
  const [found] = await tx
    .select({ id: appointment.id })
    .from(appointment)
    .where(whereRepeated(tx, viewer, asked));
  return found ? { status: "booked", appointment: (await readById(tx, found.id))! } : null;
}
