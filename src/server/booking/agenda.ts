// The agenda of the staff (R12, R25, R29, R72 to R76, R78). Read only.
// Every function asks who is looking, and the filter is in the query itself: the row of another
// barber never leaves the database.
import { and, asc, eq, exists, or, sql } from "drizzle-orm";
import type { Viewer } from "../auth/viewer";
import {
  appointment,
  barber,
  timeOff,
  workingHours,
  type AppointmentStatus,
} from "../db/business-schema";
import { withoutDetails } from "../db/errors";
import { isId } from "../input";
import type { Period } from "../staff/schedule";
import { addDays, timeZone, wallClock, weekdayOf } from "./calendar";
import { maskName, maskPhone, type MaskedName, type MaskedPhone } from "./mask";
import { byName, type Database } from "./offer";

export type AgendaItem = {
  id: string;
  startsAt: Date;
  endsAt: Date;
  serviceName: string; // R25: as it was at the booking
  priceCents: number;
  status: AppointmentStatus;
  awaitingResult: boolean; // R73: a reminder, not a state
  customer: MaskedName;
};
export type AgendaBarber = {
  id: string;
  name: string;
  periods: Period[]; // working hours of that weekday
  appointments: AgendaItem[]; // in the order of the clock
  canceled: AgendaItem[]; // R74
  timeOff: Period[]; // R92: the part of each time off that is in this day, up to "24:00"
};
export type AgendaDetails = AgendaItem & {
  barberId: string;
  barberName: string;
  customerPhone: MaskedPhone;
  cancelReason: string | null; // R78: only in the details, never in the day
};

// R12 and R15. Only the exact role "admin" goes without a filter. The barber also has to be active
// still. The changes of change-status.ts use the same filter
export const visibleTo = (viewer: Viewer) =>
  viewer.role === "admin"
    ? undefined
    : and(eq(barber.id, viewer.barberId), eq(barber.active, true));

// R29: the day goes from 00:00 to 24:00 in São Paulo. Postgres turns the two limits into instants,
// and the column stays bare so that the index on (barber_id, starts_at) serves
const startsOn = (date: string) => sql`(
  ${appointment.startsAt} >= (${date}::date)::timestamp at time zone ${timeZone}
  and ${appointment.startsAt} < (${date}::date + 1)::timestamp at time zone ${timeZone}
)`;

const overlapsDay = (date: string) => sql`(
  ${timeOff.startsAt} < (${date}::date + 1)::timestamp at time zone ${timeZone}
  and ${timeOff.endsAt} > (${date}::date)::timestamp at time zone ${timeZone}
)`;

// The hash of the link and the e-mail are not here, so they are not even read
const itemColumns = {
  id: appointment.id,
  startsAt: appointment.startsAt,
  endsAt: appointment.endsAt,
  serviceName: appointment.serviceName,
  priceCents: appointment.priceCents,
  status: appointment.status,
  firstName: appointment.customerFirstName,
  lastName: appointment.customerLastName,
};
type ItemRow = Omit<AgendaItem, "awaitingResult" | "customer"> & {
  firstName: string;
  lastName: string;
};

const toItem = ({ firstName, lastName, ...row }: ItemRow, now: Date): AgendaItem => ({
  ...row,
  awaitingResult: row.status === "scheduled" && row.endsAt.getTime() <= now.getTime(),
  customer: maskName(firstName, lastName),
});

const isCanceled = ({ status }: AgendaItem) =>
  status === "canceled_by_customer" || status === "canceled_by_shop";

// "date" was already checked by agendaDay(). Three queries, whatever the number of barbers
export async function readAgenda(
  db: Database,
  viewer: Viewer,
  { date, now }: { date: string; now: Date },
): Promise<AgendaBarber[]> {
  try {
    const rows = await db
      .select({ barberId: appointment.barberId, ...itemColumns })
      .from(barber)
      .innerJoin(appointment, and(eq(appointment.barberId, barber.id), startsOn(date)))
      .where(visibleTo(viewer))
      .orderBy(asc(appointment.startsAt), asc(appointment.createdAt));

    // After the appointments: a barber that has one is never missing here
    const hours = await db
      .select({
        id: barber.id,
        name: barber.name,
        start: workingHours.startsAt,
        end: workingHours.endsAt,
      })
      .from(barber)
      .leftJoin(
        workingHours,
        and(eq(workingHours.barberId, barber.id), eq(workingHours.weekday, weekdayOf(date))),
      )
      .where(
        and(
          visibleTo(viewer),
          // R72: a deactivated barber stays in the days that have an appointment
          or(
            eq(barber.active, true),
            exists(
              db
                .select({ one: sql`1` })
                .from(appointment)
                .where(and(eq(appointment.barberId, barber.id), startsOn(date))),
            ),
          ),
        ),
      )
      .orderBy(asc(workingHours.position));

    // R92: the barber sees their own. The same filter of the appointments
    const offs = await db
      .select({ barberId: timeOff.barberId, startsAt: timeOff.startsAt, endsAt: timeOff.endsAt })
      .from(timeOff)
      .innerJoin(barber, eq(barber.id, timeOff.barberId))
      .where(and(visibleTo(viewer), overlapsDay(date)))
      .orderBy(asc(timeOff.startsAt));

    const barbers = new Map<string, AgendaBarber>();
    for (const { id, name, start, end } of hours) {
      const found: AgendaBarber = barbers.get(id) ?? {
        id,
        name,
        periods: [],
        appointments: [],
        canceled: [],
        timeOff: [],
      };
      // Postgres answers "09:00:00"
      if (start && end) found.periods.push({ start: start.slice(0, 5), end: end.slice(0, 5) });
      barbers.set(id, found);
    }
    for (const { barberId, ...row } of rows) {
      const item = toItem(row, now);
      barbers.get(barberId)?.[isCanceled(item) ? "canceled" : "appointments"].push(item);
    }
    for (const { barberId, startsAt, endsAt } of offs) {
      const [from, to] = [wallClock(startsAt), wallClock(endsAt)];
      barbers.get(barberId)?.timeOff.push({
        start: from.date < date ? "00:00" : from.time,
        end: to.date > date ? "24:00" : to.time,
      });
    }
    return [...barbers.values()].sort(byName);
  } catch (error) {
    throw withoutDetails(error);
  }
}

// R75: malformed, unknown and of another barber are all null. The second and the third are the
// same thing for the query, which finds no row
export async function findAgendaItem(
  db: Database,
  viewer: Viewer,
  id: string,
  now: Date,
): Promise<AgendaDetails | null> {
  if (!isId(id)) return null;
  try {
    const [found] = await db
      .select({
        item: itemColumns,
        barberId: barber.id,
        phone: appointment.customerPhone,
        cancelReason: appointment.cancelReason,
        barberName: barber.name,
      })
      .from(appointment)
      .innerJoin(barber, eq(barber.id, appointment.barberId))
      .where(and(eq(appointment.id, id), visibleTo(viewer)));
    if (!found) return null;
    return {
      ...toItem(found.item, now),
      barberId: found.barberId,
      barberName: found.barberName,
      customerPhone: maskPhone(found.phone),
      cancelReason: found.cancelReason,
    };
  } catch (error) {
    throw withoutDetails(error);
  }
}

// The first day, from today on, on which who is looking has someone working: where the agenda of a
// visitor of the demo opens, so that it is not empty. null when nobody has working hours
export async function firstWorkingDay(db: Database, viewer: Viewer, today: string) {
  const rows = await db
    .selectDistinct({ weekday: workingHours.weekday })
    .from(workingHours)
    .innerJoin(barber, eq(barber.id, workingHours.barberId))
    .where(and(eq(barber.active, true), visibleTo(viewer)));
  const worked = new Set(rows.map((row) => row.weekday));
  const week = Array.from({ length: 7 }, (_, days) => addDays(today, days));
  return week.find((date) => worked.has(weekdayOf(date))) ?? null;
}
