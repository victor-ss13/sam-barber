// Register of barbers and their weekly hours (R2, R27, R52, R53, R55).
// There is no delete function on purpose.
import { and, asc, eq, gt } from "drizzle-orm";
import { appointment, barber, workingHours } from "../db/business-schema";
import type { getDb } from "../db/client";
import { databaseRefusal, withoutDetails } from "../db/errors";
import { session, user } from "../db/schema";
import { isId, nameSchema } from "../input";
import { parseSchedule, type Period, type ScheduleError, type Weekday } from "./schedule";

export type Database = ReturnType<typeof getDb>;

export type BarberInput = { name: string; hours: unknown };

export type AccessState = "none" | "active" | "provisional" | "demo";

export type BarberSummary = {
  id: string;
  name: string;
  active: boolean;
  access: AccessState;
  days: Weekday[]; // days with at least one period
};

export type BarberDetails = {
  id: string;
  name: string;
  active: boolean;
  access: AccessState;
  email: string | null;
  hours: { weekday: Weekday; periods: Period[] }[]; // always the seven days
};

export type BarberErrors = {
  name?: "required" | "too_long" | "control_chars" | "rejected";
  hours?: ScheduleError[];
};

export type CreateResult =
  | { status: "created"; id: string }
  | { status: "invalid"; errors: BarberErrors }
  | { status: "duplicate_name" };
export type UpdateResult =
  | { status: "updated"; id: string }
  | { status: "invalid"; errors: BarberErrors }
  | { status: "duplicate_name" }
  | { status: "not_found" };
export type SetActiveResult =
  { status: "updated"; id: string } | { status: "not_found" } | { status: "has_appointments" };

// "demo": the access of the public demo (R106), with nothing to manage
const accessState = (
  userId: string | null,
  mustChange: boolean | null,
  demo: boolean | null,
): AccessState =>
  !userId ? "none" : demo ? "demo" : mustChange === false ? "active" : "provisional";

function parseInput(input: BarberInput) {
  const name = nameSchema.safeParse(input.name);
  const schedule = parseSchedule(input.hours);
  if (name.success && schedule.ok) {
    return { ok: true, name: name.data, rows: schedule.rows } as const;
  }
  const errors: BarberErrors = {};
  if (!name.success) errors.name = name.error.issues[0].message as BarberErrors["name"];
  if (!schedule.ok) errors.hours = schedule.errors;
  return { ok: false, errors } as const;
}

// The rows of the database already passed the CHECKs; here its refusal becomes a result
function toResult(error: unknown): { status: "duplicate_name" } {
  const { code, constraint } = databaseRefusal(error);
  if (code === "23505" && constraint === "barber_name_unique") return { status: "duplicate_name" };
  throw withoutDetails(error);
}

export async function listBarbers(db: Database): Promise<BarberSummary[]> {
  const barbers = await db
    .select({
      id: barber.id,
      name: barber.name,
      active: barber.active,
      userId: barber.userId,
      mustChange: user.mustChangePassword,
      demo: user.demo,
    })
    .from(barber)
    .leftJoin(user, eq(user.id, barber.userId));
  const hours = await db
    .select({ barberId: workingHours.barberId, weekday: workingHours.weekday })
    .from(workingHours)
    .orderBy(asc(workingHours.weekday));

  return barbers
    .map(({ userId, mustChange, demo, ...row }) => ({
      ...row,
      access: accessState(userId, mustChange, demo),
      days: [
        ...new Set(hours.filter((h) => h.barberId === row.id).map((h) => h.weekday as Weekday)),
      ],
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export async function findBarber(db: Database, id: string): Promise<BarberDetails | null> {
  if (!isId(id)) return null;
  const [row] = await db
    .select({
      id: barber.id,
      name: barber.name,
      active: barber.active,
      userId: barber.userId,
      email: user.email,
      mustChange: user.mustChangePassword,
      demo: user.demo,
    })
    .from(barber)
    .leftJoin(user, eq(user.id, barber.userId))
    .where(eq(barber.id, id));
  if (!row) return null;
  const hours = await db
    .select()
    .from(workingHours)
    .where(eq(workingHours.barberId, id))
    .orderBy(asc(workingHours.weekday), asc(workingHours.position));

  const { userId, mustChange, demo, email, ...details } = row;
  return {
    ...details,
    email: demo ? null : email,
    access: accessState(userId, mustChange, demo),
    hours: ([0, 1, 2, 3, 4, 5, 6] as const).map((weekday) => ({
      weekday,
      // Postgres answers "09:00:00"; the screen and the rules use "09:00"
      periods: hours
        .filter((h) => h.weekday === weekday)
        .map((h) => ({ start: h.startsAt.slice(0, 5), end: h.endsAt.slice(0, 5) })),
    })),
  };
}

export async function createBarber(db: Database, input: BarberInput): Promise<CreateResult> {
  const parsed = parseInput(input);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    // One transaction: the barber and the hours are saved together, or nothing is
    const id = await db.transaction(async (tx) => {
      const [row] = await tx.insert(barber).values({ name: parsed.name }).returning();
      if (parsed.rows.length) {
        await tx.insert(workingHours).values(parsed.rows.map((h) => ({ ...h, barberId: row.id })));
      }
      return row.id;
    });
    return { status: "created", id };
  } catch (error) {
    return toResult(error);
  }
}

export async function updateBarber(
  db: Database,
  id: string,
  input: BarberInput,
): Promise<UpdateResult> {
  if (!isId(id)) return { status: "not_found" };
  const parsed = parseInput(input);
  if (!parsed.ok) return { status: "invalid", errors: parsed.errors };
  try {
    return await db.transaction(async (tx) => {
      // SELECT ... FOR UPDATE: a second save of this barber waits here until the first one
      // commits, so the periods of two saves never mix
      const [row] = await tx.select().from(barber).where(eq(barber.id, id)).for("update");
      if (!row) return { status: "not_found" } as const;

      await tx.update(barber).set({ name: parsed.name }).where(eq(barber.id, id));
      // The user of Better Auth keeps a copy of the name
      if (row.userId) {
        await tx.update(user).set({ name: parsed.name }).where(eq(user.id, row.userId));
      }
      // Working hours have no history of their own: they are replaced as a whole
      await tx.delete(workingHours).where(eq(workingHours.barberId, id));
      if (parsed.rows.length) {
        await tx.insert(workingHours).values(parsed.rows.map((h) => ({ ...h, barberId: id })));
      }
      return { status: "updated", id } as const;
    });
  } catch (error) {
    return toResult(error);
  }
}

// R27 and R55: never deleted, only deactivated and reactivated
export async function setBarberActive(
  db: Database,
  id: string,
  active: boolean,
  now = new Date(),
): Promise<SetActiveResult> {
  if (!isId(id)) return { status: "not_found" };
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx.select().from(barber).where(eq(barber.id, id)).for("update");
      if (!row) return { status: "not_found" } as const;

      // R27. book() locks this same row first, so a booking is either already visible here or
      // will find the barber deactivated
      if (!active) {
        const [future] = await tx
          .select({ id: appointment.id })
          .from(appointment)
          .where(
            and(
              eq(appointment.barberId, id),
              eq(appointment.status, "scheduled"),
              gt(appointment.startsAt, now),
            ),
          )
          .limit(1);
        if (future) return { status: "has_appointments" } as const;
      }
      await tx.update(barber).set({ active }).where(eq(barber.id, id));
      // R55: access is lost at once. The password stays for a reactivation
      if (!active && row.userId) await tx.delete(session).where(eq(session.userId, row.userId));
      return { status: "updated", id } as const;
    });
  } catch (error) {
    throw withoutDetails(error);
  }
}
