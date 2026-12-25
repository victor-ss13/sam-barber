// What the public site offers (R23, R58 to R61). Read only.
// Anyone can call these: every query names its columns, so that e-mail, user_id and access state
// never leave the database. That is why listBarbers, of the internal area, is not reused.
import { and, asc, eq } from "drizzle-orm";
import { barber, service, workingHours } from "../db/business-schema";
import type { getDb } from "../db/client";
import { isId } from "../input";
import type { Weekday } from "../staff/schedule";
import { bookableDates, weekdayOf } from "./calendar";
import { freeTimes } from "./free-times";

export type Database = ReturnType<typeof getDb>;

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

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR");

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
async function findBarberHours(db: Database, id: string) {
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

export async function findFreeTimes(
  db: Database,
  { serviceId, barberId, now }: { serviceId: string; barberId: string; now: Date },
): Promise<FreeTimesResult> {
  const [offeredService, hours] = await Promise.all([
    findOfferedService(db, serviceId),
    findBarberHours(db, barberId),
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
        durationMinutes: offeredService.durationMinutes,
        date,
        now,
      }),
    })),
  };
}
