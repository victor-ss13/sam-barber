// Time off of the barbers (R2, R7, R8, R85 to R89): what would be canceled, the registration that
// cancels it, the removal and the list. Only the admin. Reading the free times is in offer.ts.
import { and, asc, count, eq, gt, inArray, lt, sql } from "drizzle-orm";
import type { Viewer } from "../auth/viewer";
import {
  appointment,
  appointmentEvent,
  barber,
  notification,
  timeOff,
} from "../db/business-schema";
import { databaseRefusal, withoutDetails } from "../db/errors";
import { isId } from "../input";
import { maskName, type MaskedName } from "./mask";
import { instantOf, type Database, type Reader } from "./offer";
import {
  noticeError,
  parsePeriod,
  type PeriodErrors,
  type TimeOffInput,
  type TimeOffPeriod,
} from "./time-off-period";

export const timeOffReason = "Folga do barbeiro"; // R88

export type AffectedAppointment = {
  id: string;
  startsAt: Date;
  serviceName: string;
  customer: MaskedName; // R76
};
export type TimeOffItem = { id: string; startsAt: Date; endsAt: Date; removable: boolean };

type Refusal =
  | { status: "not_allowed" }
  | { status: "barber_unavailable" } // malformed, unknown or deactivated (R85)
  | { status: "invalid"; errors: PeriodErrors }
  | { status: "overlaps" }; // R87
export type PreviewResult =
  Refusal | { status: "preview"; period: TimeOffPeriod; appointments: AffectedAppointment[] };
export type CreateResult =
  | Refusal
  // R88: an appointment appeared that the admin did not see. Nothing was written
  | { status: "changed"; period: TimeOffPeriod; appointments: AffectedAppointment[] }
  | { status: "created"; canceled: number };
export type RemoveResult = { status: "not_allowed" | "not_found" | "started" | "removed" };

const boundaries = async (db: Reader, { from, to }: TimeOffPeriod) => ({
  startsAt: await instantOf(db, from.date, from.time),
  endsAt: await instantOf(db, to.date, to.time),
});
type Range = Awaited<ReturnType<typeof boundaries>>;

const overlapsTimeOff = async (db: Reader, barberId: string, { startsAt, endsAt }: Range) => {
  const found = await db
    .select({ id: timeOff.id })
    .from(timeOff)
    .where(
      and(
        eq(timeOff.barberId, barberId),
        lt(timeOff.startsAt, endsAt),
        gt(timeOff.endsAt, startsAt),
      ),
    );
  return found.length > 0;
};

// R88: the scheduled ones that take any part of the period. Touching its start or end is not taking
const affected = (db: Reader, barberId: string, { startsAt, endsAt }: Range) =>
  db
    .select({
      id: appointment.id,
      startsAt: appointment.startsAt,
      serviceName: appointment.serviceName,
      firstName: appointment.customerFirstName,
      lastName: appointment.customerLastName,
      hasEmail: sql<boolean>`${appointment.customerEmail} is not null`,
    })
    .from(appointment)
    .where(
      and(
        eq(appointment.barberId, barberId),
        eq(appointment.status, "scheduled"),
        lt(appointment.startsAt, endsAt),
        gt(appointment.endsAt, startsAt),
      ),
    );
type AffectedRow = Awaited<ReturnType<typeof affected>>[number];

const shownOf = (rows: AffectedRow[]): AffectedAppointment[] =>
  rows
    .toSorted((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map(({ id, startsAt, serviceName, firstName, lastName }) => ({
      id,
      startsAt,
      serviceName,
      customer: maskName(firstName, lastName),
    }));

// What the admin confirms (R88). Nothing is locked: createTimeOff reads it all again
export async function previewTimeOff(
  db: Database,
  viewer: Viewer,
  barberId: string,
  input: TimeOffInput,
  now: Date,
): Promise<PreviewResult> {
  if (viewer.role !== "admin") return { status: "not_allowed" };
  if (!isId(barberId)) return { status: "barber_unavailable" };
  const parsed = parsePeriod(input);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  const { period } = parsed;
  const late = noticeError(period, now);
  if (late) return { status: "invalid", errors: late };

  try {
    const [found] = await db
      .select({ id: barber.id })
      .from(barber)
      .where(and(eq(barber.id, barberId), eq(barber.active, true)));
    if (!found) return { status: "barber_unavailable" };
    const range = await boundaries(db, period);
    if (await overlapsTimeOff(db, barberId, range)) return { status: "overlaps" };
    const rows = await affected(db, barberId, range);
    return { status: "preview", period, appointments: shownOf(rows) };
  } catch (error) {
    throw withoutDetails(error);
  }
}

// R80 for this operation: the same barber, start and end answer as the first time. The events of
// the cancellations carry the instant of the time off, which is how they are counted again
async function findRepeated(tx: Reader, barberId: string, { startsAt, endsAt }: Range) {
  // As text: a Date would lose the microseconds, and the comparison would find nothing
  const [found] = await tx
    .select({ createdAt: sql<string>`${timeOff.createdAt}::text` })
    .from(timeOff)
    .where(
      and(
        eq(timeOff.barberId, barberId),
        eq(timeOff.startsAt, startsAt),
        eq(timeOff.endsAt, endsAt),
      ),
    );
  if (!found) return null;
  const [{ canceled }] = await tx
    .select({ canceled: count() })
    .from(appointmentEvent)
    .innerJoin(appointment, eq(appointment.id, appointmentEvent.appointmentId))
    .where(
      and(
        eq(appointment.barberId, barberId),
        eq(appointmentEvent.actor, "system"),
        eq(appointmentEvent.createdAt, sql`${found.createdAt}::timestamptz`),
      ),
    );
  return { status: "created" as const, canceled };
}

// R8, R14, R18, R88. "now" is when the request arrived (R86). "seen" are the ids that the admin
// saw: they are only compared, and never choose what is canceled
export async function createTimeOff(
  db: Database,
  viewer: Viewer,
  barberId: string,
  input: TimeOffInput,
  seen: unknown,
  now: Date,
): Promise<CreateResult> {
  if (viewer.role !== "admin") return { status: "not_allowed" };
  if (!isId(barberId)) return { status: "barber_unavailable" };
  const parsed = parsePeriod(input);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  const { period } = parsed;
  const confirmed = new Set(Array.isArray(seen) ? seen : []);

  try {
    // All or nothing: the time off, the cancellations, the events and the notices
    return await db.transaction(async (tx): Promise<CreateResult> => {
      // 1. The row that reserve() locks first. While it is held, no booking enters the period
      const [locked] = await tx
        .select({ id: barber.id, active: barber.active })
        .from(barber)
        .where(eq(barber.id, barberId))
        .for("update");
      if (!locked) return { status: "barber_unavailable" };

      const range = await boundaries(tx, period);
      const repeated = await findRepeated(tx, locked.id, range);
      if (repeated) return repeated;
      if (!locked.active) return { status: "barber_unavailable" };
      const late = noticeError(period, now);
      if (late) return { status: "invalid", errors: late };
      if (await overlapsTimeOff(tx, locked.id, range)) return { status: "overlaps" };

      // 2. The appointments, in the order of the id. Who cancels or completes one of them locks
      // only that row: with the lock, the state is read again, and one that left "scheduled" in
      // the meantime is not here anymore
      const rows = await affected(tx, locked.id, range).orderBy(asc(appointment.id)).for("update");
      if (rows.some((row) => !confirmed.has(row.id))) {
        return { status: "changed", period, appointments: shownOf(rows) };
      }

      // clock_timestamp(), after the waits, so that no event is older than the one before it
      const [{ createdAt }] = await tx
        .insert(timeOff)
        .values({ barberId: locked.id, ...range, createdAt: sql`clock_timestamp()` })
        .returning({ createdAt: sql<string>`${timeOff.createdAt}::text` });
      if (!rows.length) return { status: "created", canceled: 0 };

      await tx
        .update(appointment)
        .set({ status: "canceled_by_shop", cancelReason: timeOffReason })
        .where(
          inArray(
            appointment.id,
            rows.map((row) => row.id),
          ),
        );
      await tx.insert(appointmentEvent).values(
        rows.map((row) => ({
          appointmentId: row.id,
          fromStatus: "scheduled" as const,
          toStatus: "canceled_by_shop" as const,
          actor: "system" as const,
          userId: viewer.userId,
          createdAt: sql`${createdAt}::timestamptz`,
        })),
      );
      await tx.insert(notification).values(
        rows.flatMap((row) =>
          (row.hasEmail ? (["whatsapp", "email"] as const) : (["whatsapp"] as const)).map(
            (channel) => ({
              appointmentId: row.id,
              channel,
              kind: "canceled" as const,
              status: "simulated" as const, // R32
            }),
          ),
        ),
      );
      return { status: "created", canceled: rows.length };
    });
  } catch (error) {
    // The database has the last word (R87)
    const { code, constraint } = databaseRefusal(error);
    if (code === "23P01" && constraint === "time_off_barber_overlap") return { status: "overlaps" };
    throw withoutDetails(error);
  }
}

// R89: only one that has not started. The canceled appointments stay canceled
export async function removeTimeOff(
  db: Database,
  viewer: Viewer,
  barberId: string,
  id: string,
  now: Date,
): Promise<RemoveResult> {
  if (viewer.role !== "admin") return { status: "not_allowed" };
  if (!isId(barberId) || !isId(id)) return { status: "not_found" };
  try {
    return await db.transaction(async (tx): Promise<RemoveResult> => {
      // The same queue of bookings and of createTimeOff()
      await tx.select({ id: barber.id }).from(barber).where(eq(barber.id, barberId)).for("update");
      const its = and(eq(timeOff.id, id), eq(timeOff.barberId, barberId));
      const [found] = await tx.select({ startsAt: timeOff.startsAt }).from(timeOff).where(its);
      if (!found) return { status: "not_found" };
      if (found.startsAt.getTime() <= now.getTime()) return { status: "started" };
      await tx.delete(timeOff).where(its);
      return { status: "removed" };
    });
  } catch (error) {
    throw withoutDetails(error);
  }
}

// The current and the future ones. The past ones are not shown
export async function listTimeOff(
  db: Database,
  viewer: Viewer,
  barberId: string,
  now: Date,
): Promise<TimeOffItem[] | null> {
  if (viewer.role !== "admin" || !isId(barberId)) return null;
  const rows = await db
    .select({ id: timeOff.id, startsAt: timeOff.startsAt, endsAt: timeOff.endsAt })
    .from(timeOff)
    .where(and(eq(timeOff.barberId, barberId), gt(timeOff.endsAt, now)))
    .orderBy(asc(timeOff.startsAt));
  return rows.map((row) => ({ ...row, removable: row.startsAt.getTime() > now.getTime() }));
}
