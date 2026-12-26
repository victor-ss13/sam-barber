// What the public site offers (R5, R20, R23, R58 to R61). Read only.
// Anyone can call these: every query names its columns, so that e-mail, user_id and access state
// never leave the database. That is why listBarbers, of the internal area, is not reused.
import { and, asc, eq, gt, notInArray, sql } from "drizzle-orm";
import { appointment, barber, service, timeOff, workingHours } from "../db/business-schema";
import type { getDb } from "../db/client";
import { isId } from "../input";
import type { Period, Weekday } from "../staff/schedule";
import { bookableDates, isShortNotice, timeZone, wallClock, weekdayOf } from "./calendar";
import { freeTimes } from "./free-times";

export type Database = ReturnType<typeof getDb>;
// What a query needs, so that it runs both on its own and inside a transaction
export type Reader = Pick<Database, "select" | "execute">;
export type Writer = Reader & Pick<Database, "insert" | "update" | "delete">;

export type OfferedService = {
  id: string;
  name: string;
  durationMinutes: number;
  priceCents: number;
};
export type OfferedBarber = { id: string; name: string; days: Weekday[] };
export type DayTimes = { date: string; times: string[] };

// Expected outcomes are return values, as in the registers. "Unavailable" does not say whether the
// id is malformed, unknown or deactivated: the customer does the same thing in the three cases.
export type FreeTimesResult =
  | { status: "service_unavailable" }
  | { status: "barber_unavailable" }
  | {
      status: "found";
      service: OfferedService;
      barber: OfferedBarber;
      days: DayTimes[]; // every date of R59, also the ones without a free time
    };

const serviceColumns = {
  id: service.id,
  name: service.name,
  durationMinutes: service.durationMinutes,
  priceCents: service.priceCents,
};

export const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, "pt-BR");

export async function listOfferedServices(db: Database): Promise<OfferedService[]> {
  const rows = await db.select(serviceColumns).from(service).where(eq(service.active, true));
  return rows.sort(byName);
}

export async function findOfferedService(db: Database, id: string): Promise<OfferedService | null> {
  if (!isId(id)) return null;
  const [row] = await db
    .select(serviceColumns)
    .from(service)
    .where(and(eq(service.id, id), eq(service.active, true)));
  return row ?? null;
}

// R23: every barber does every service, so this list does not depend on the service.
export async function listOfferedBarbers(db: Database): Promise<OfferedBarber[]> {
  // R61: the inner join leaves out whoever has no working hours
  const rows = await db
    .selectDistinct({ id: barber.id, name: barber.name, weekday: workingHours.weekday })
    .from(barber)
    .innerJoin(workingHours, eq(workingHours.barberId, barber.id))
    .where(eq(barber.active, true))
    .orderBy(asc(workingHours.weekday));

  const barbers = new Map<string, OfferedBarber>();
  for (const { id, name, weekday } of rows) {
    const found = barbers.get(id) ?? { id, name, days: [] };
    found.days.push(weekday as Weekday);
    barbers.set(id, found);
  }
  return [...barbers.values()].sort(byName);
}

// The barber and the weekly hours in one query, whatever the number of days calculated from them
export async function findBarberHours(db: Reader, id: string) {
  if (!isId(id)) return null;
  const rows = await db
    .select({
      id: barber.id,
      name: barber.name,
      weekday: workingHours.weekday,
      startsAt: workingHours.startsAt,
      endsAt: workingHours.endsAt,
    })
    .from(barber)
    .innerJoin(workingHours, eq(workingHours.barberId, barber.id))
    .where(and(eq(barber.id, id), eq(barber.active, true)))
    .orderBy(asc(workingHours.weekday));
  if (!rows.length) return null;

  const { name } = rows[0];
  const days = [...new Set(rows.map((row) => row.weekday as Weekday))];
  return {
    barber: { id: rows[0].id, name, days } satisfies OfferedBarber,
    periodsOf: (weekday: Weekday) =>
      rows
        .filter((row) => row.weekday === weekday)
        // Postgres answers "09:00:00"
        .map((row) => ({ start: row.startsAt.slice(0, 5), end: row.endsAt.slice(0, 5) })),
  };
}

// R5: what is already taken from now on, in one query for all the days. Only the canceled ones
// free the time, as in the constraint of the database.
export async function findBusyTimes(db: Reader, barberId: string, now: Date) {
  const rows = await db
    .select({ startsAt: appointment.startsAt, endsAt: appointment.endsAt })
    .from(appointment)
    .where(
      and(
        eq(appointment.barberId, barberId),
        gt(appointment.endsAt, now),
        notInArray(appointment.status, ["canceled_by_customer", "canceled_by_shop"]),
      ),
    );
  // Start and end are on the same date: no working hours pass midnight (R52)
  const taken = rows.map(({ startsAt, endsAt }) => ({
    date: wallClock(startsAt).date,
    period: { start: wallClock(startsAt).time, end: wallClock(endsAt).time },
  }));
  return (date: string): Period[] =>
    taken.filter((item) => item.date === date).map((item) => item.period);
}

// R90: the time off from now on, cut into the part of each day. It may cross midnight, so it does
// not fit in findBusyTimes()
export async function findTimeOff(db: Reader, barberId: string, now: Date) {
  const rows = await db
    .select({ startsAt: timeOff.startsAt, endsAt: timeOff.endsAt })
    .from(timeOff)
    .where(and(eq(timeOff.barberId, barberId), gt(timeOff.endsAt, now)));
  const periods = rows.map(({ startsAt, endsAt }) => ({
    from: wallClock(startsAt),
    to: wallClock(endsAt),
  }));
  // "24:00" is the end of the day for the arithmetic of freeTimes()
  return (date: string): Period[] =>
    periods
      .filter(({ from, to }) => from.date <= date && date <= to.date)
      .map(({ from, to }) => ({
        start: from.date === date ? from.time : "00:00",
        end: to.date === date ? to.time : "24:00",
      }));
}

// R29: Postgres turns the date and the time on the wall into an instant, with the rules of the
// zone. Only for texts already checked by isDate and isSlotTime.
export async function instantOf(db: Reader, date: string, time: string): Promise<Date> {
  const { rows } = await db.execute<{ seconds: number }>(
    sql`select extract(epoch from (${date}::date + ${time}::time) at time zone ${timeZone})::float8 as seconds`,
  );
  return new Date(rows[0].seconds * 1000);
}

export async function findFreeTimes(
  db: Database,
  { serviceId, barberId, now }: { serviceId: string; barberId: string; now: Date },
): Promise<FreeTimesResult> {
  const none = () => [];
  const [offeredService, hours, busyOn, timeOffOn] = await Promise.all([
    findOfferedService(db, serviceId),
    findBarberHours(db, barberId),
    isId(barberId) ? findBusyTimes(db, barberId, now) : none,
    isId(barberId) ? findTimeOff(db, barberId, now) : none,
  ]);
  if (!offeredService) return { status: "service_unavailable" };
  if (!hours) return { status: "barber_unavailable" };

  return {
    status: "found",
    service: offeredService,
    barber: hours.barber,
    days: bookableDates(now).map((date) => ({
      date,
      times: freeTimes({
        periods: hours.periodsOf(weekdayOf(date)),
        busy: [...busyOn(date), ...timeOffOn(date)],
        durationMinutes: offeredService.durationMinutes,
        date,
        now,
      }),
    })),
  };
}

type Found = Extract<FreeTimesResult, { status: "found" }>;
export type ChosenTimeResult =
  | Exclude<FreeTimesResult, { status: "found" }>
  | (Omit<Found, "status"> & { status: "time_unavailable" }) // with the times to choose from
  | {
      status: "found";
      service: OfferedService;
      barber: OfferedBarber;
      shortNotice: boolean; // R20
    };

// What the last step shows before the confirmation. It proves nothing: book() checks it all again
export async function findChosenTime(
  db: Database,
  choice: { serviceId: string; barberId: string; date: string; time: string; now: Date },
): Promise<ChosenTimeResult> {
  const { date, time, now } = choice;
  const result = await findFreeTimes(db, choice);
  if (result.status !== "found") return result;
  // A malformed date or time is not in the list either
  if (!result.days.find((day) => day.date === date)?.times.includes(time)) {
    return { ...result, status: "time_unavailable" };
  }
  return {
    status: "found",
    service: result.service,
    barber: result.barber,
    shortNotice: isShortNotice(await instantOf(db, date, time), now),
  };
}
