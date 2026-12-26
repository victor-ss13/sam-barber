// R26 and R91: the appointments that the current working hours of the barber no longer hold.
// Changing the hours cancels nothing: the admin reads this list and decides
import { and, asc, eq, gt } from "drizzle-orm";
import type { Viewer } from "../auth/viewer";
import { appointment, barber } from "../db/business-schema";
import { withoutDetails } from "../db/errors";
import { isId } from "../input";
import { wallClock, weekdayOf } from "./calendar";
import { fitsInHours } from "./free-times";
import { maskName } from "./mask";
import { findBarberHours, type Database } from "./offer";
import type { AffectedAppointment } from "./time-off";

// null: not the admin, or no such barber
export async function listOutsideHours(
  db: Database,
  viewer: Viewer,
  barberId: string,
  now: Date,
): Promise<AffectedAppointment[] | null> {
  if (viewer.role !== "admin" || !isId(barberId)) return null;
  try {
    const rows = await db
      .select({
        id: appointment.id,
        startsAt: appointment.startsAt,
        endsAt: appointment.endsAt,
        serviceName: appointment.serviceName,
        firstName: appointment.customerFirstName,
        lastName: appointment.customerLastName,
      })
      .from(appointment)
      .innerJoin(barber, eq(barber.id, appointment.barberId))
      .where(
        and(
          eq(appointment.barberId, barberId),
          eq(appointment.status, "scheduled"),
          gt(appointment.startsAt, now),
        ),
      )
      .orderBy(asc(appointment.startsAt));
    if (!rows.length) return [];

    // null: no working hours at all, or deactivated. Nothing fits
    const hours = await findBarberHours(db, barberId);
    return rows
      .filter(({ startsAt, endsAt }) => {
        const { date, time } = wallClock(startsAt);
        const minutes = (endsAt.getTime() - startsAt.getTime()) / 60_000;
        return !fitsInHours(hours?.periodsOf(weekdayOf(date)) ?? [], time, minutes);
      })
      .map(({ id, startsAt, serviceName, firstName, lastName }) => ({
        id,
        startsAt,
        serviceName,
        customer: maskName(firstName, lastName),
      }));
  } catch (error) {
    throw withoutDetails(error);
  }
}
