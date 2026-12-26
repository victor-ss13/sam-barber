// The appointments that an access opens (R40, R94, R96). The phone comes from the access, and it
// is in the WHERE of every read and of the lock. No name, phone or e-mail comes out of here.
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { readById, type PublicAppointment } from "../booking/appointment";
import { cancelAsCustomer, type CancelResult } from "../booking/cancel";
import { wallClock } from "../booking/calendar";
import type { Database } from "../booking/offer";
import { appointment, barber } from "../db/business-schema";
import { withoutDetails } from "../db/errors";
import { isId } from "../input";
import { findAccess } from "./access";

export type CustomerItem = {
  id: string;
  serviceName: string;
  barberName: string;
  priceCents: number;
  date: string;
  time: string;
};
type NoAccess = { status: "no_access" }; // never opened, ended or expired
type NotFound = { status: "not_found" }; // R96: also the one of another phone

// Only the future ones (R40), whoever booked them
const openTo = (phone: string, now: Date) =>
  and(eq(appointment.customerPhone, phone), gt(appointment.startsAt, now))!;

export async function listCustomerAppointments(
  db: Database,
  token: unknown,
  now: Date,
): Promise<NoAccess | { status: "found"; appointments: CustomerItem[] }> {
  const access = await findAccess(db, token, now);
  if (!access) return { status: "no_access" };
  try {
    const rows = await db
      .select({
        id: appointment.id,
        serviceName: appointment.serviceName,
        barberName: barber.name,
        priceCents: appointment.priceCents,
        startsAt: appointment.startsAt,
      })
      .from(appointment)
      .innerJoin(barber, eq(barber.id, appointment.barberId))
      .where(and(openTo(access.phone, now), eq(appointment.status, "scheduled")))
      .orderBy(asc(appointment.startsAt));
    const appointments = rows.map(({ startsAt, ...row }) => ({ ...row, ...wallClock(startsAt) }));
    return { status: "found", appointments };
  } catch (error) {
    throw withoutDetails(error);
  }
}

// Also a canceled one, which the person has just canceled and still sees
export async function findCustomerAppointment(
  db: Database,
  token: unknown,
  id: string,
  now: Date,
): Promise<NoAccess | NotFound | { status: "found"; appointment: PublicAppointment }> {
  const access = await findAccess(db, token, now);
  if (!access) return { status: "no_access" };
  if (!isId(id)) return { status: "not_found" };
  try {
    const [mine] = await db
      .select({ id: appointment.id })
      .from(appointment)
      .where(
        and(
          eq(appointment.id, id),
          openTo(access.phone, now),
          inArray(appointment.status, ["scheduled", "canceled_by_customer", "canceled_by_shop"]),
        ),
      );
    if (!mine) return { status: "not_found" };
    return { status: "found", appointment: (await readById(db, mine.id))! };
  } catch (error) {
    throw withoutDetails(error);
  }
}

export async function cancelWithAccess(
  db: Database,
  token: unknown,
  id: string,
  now: Date,
): Promise<NoAccess | CancelResult> {
  const access = await findAccess(db, token, now);
  if (!access) return { status: "no_access" };
  if (!isId(id)) return { status: "not_found" };
  return cancelAsCustomer(db, and(eq(appointment.id, id), openTo(access.phone, now))!, now);
}
