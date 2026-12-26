// R34, R109 and R112: erases what there is and writes the example again, all or nothing
import { setTimeout as sleep } from "node:timers/promises";
import { and, eq, ne, notInArray, or, sql } from "drizzle-orm";
import type { Database, Writer } from "../booking/offer";
import * as business from "../db/business-schema";
import { databaseRefusal, withoutDetails } from "../db/errors";
import { account, rateLimit, session, user, verification } from "../db/schema";
import { isDemoMode } from "../env";
import { buildExample } from "./example";
import { demoUsers } from "./users";

export type ResetResult = "done" | "already_done" | "not_prepared" | "demo_off";

const minimumMinutesBetween = 60;
const retries = 3;
const waitForTheFirstLock = "2s";

// The steps after which a test may force a failure
export type ResetStep = "locked" | "erased" | "written";
type Options = {
  // For db:demo-init: makes the mark of R112 in the same transaction, and does not wait an hour
  prepare?: boolean;
  afterStep?: (step: ResetStep) => void | Promise<void>;
};

// Every table that is erased or written. The order is the one of the first try: "barber", which a
// booking locks first (locks.ts)
const lockedTables = [
  business.barber,
  business.service,
  business.workingHours,
  business.timeOff,
  business.customerAccount,
  business.customerAccess,
  business.verificationCode,
  business.appointment,
  business.appointmentEvent,
  business.notification,
  business.visitorUsage,
  user,
  account,
  session,
  verification,
  rateLimit,
];
type LockedTable = (typeof lockedTables)[number];

class Busy extends Error {
  constructor(readonly table: LockedTable) {
    super("table in use");
  }
}

export async function resetDemo(
  db: Database,
  now: Date,
  options: Options = {},
): Promise<ResetResult> {
  if (!isDemoMode()) return "demo_off";
  let first: LockedTable = business.barber;
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.transaction((tx) => resetIn(tx, now, first, options));
    } catch (error) {
      if (error instanceof Busy) first = error.table;
      const { code } = databaseRefusal(error);
      // Someone else holds what is needed: everything was undone, and it begins again
      const busy = error instanceof Busy || code === "55P03" || code === "40P01";
      if (!busy) throw withoutDetails(error);
      if (attempt === retries) throw new Error("Database failure: the tables stayed in use");
      await sleep(200 * (attempt + 1));
    }
  }
}

async function resetIn(
  tx: Writer,
  now: Date,
  first: LockedTable,
  { prepare, afterStep }: Options,
): Promise<ResetResult> {
  await tx.execute(sql.raw(`set local lock_timeout = '${waitForTheFirstLock}'`));
  if (prepare) {
    await tx.insert(business.demoState).values({ preparedAt: now }).onConflictDoNothing();
  }
  // Two cleanings at once: the second waits here, and then reads that it was done
  const [state] = await tx.select().from(business.demoState).for("update");
  if (!state) return "not_prepared"; // R112
  const since = state.resetAt ? now.getTime() - state.resetAt.getTime() : Infinity;
  if (!prepare && since < minimumMinutesBetween * 60_000) return "already_done";

  await lockTables(tx, first);
  await afterStep?.("locked");
  await erase(tx);
  await afterStep?.("erased");
  await write(tx, now);
  await tx.update(business.demoState).set({ resetAt: now });
  await afterStep?.("written");
  return "done";
}

// EXCLUSIVE: the pages still read, and every change waits for the end. Only the first lock is
// waited for, while nothing else is held. The others are taken at once or not at all, so that this
// never stands in a circle of waits with a request, which the database could end by failing the one
// of the person. The next try waits for the table that was busy: waiting is also what makes the
// database interrupt its own VACUUM
async function lockTables(tx: Writer, first: LockedTable) {
  await tx.execute(sql`lock table ${first} in exclusive mode`);
  for (const table of lockedTables) {
    if (table === first) continue;
    try {
      await tx.execute(sql`lock table ${table} in exclusive mode nowait`);
    } catch (error) {
      if (databaseRefusal(error).code === "55P03") throw new Busy(table);
      throw error;
    }
  }
}

// In the order of the foreign keys. R109: only the real admins stay, with password and session
async function erase(tx: Writer) {
  await tx.delete(business.notification);
  await tx.delete(business.appointmentEvent);
  await tx.delete(business.appointment);
  await tx.delete(business.customerAccess);
  await tx.delete(business.customerAccount);
  await tx.delete(business.verificationCode);
  await tx.delete(business.timeOff);
  await tx.delete(business.workingHours);
  await tx.delete(business.barber);
  await tx.delete(business.service);
  await tx.delete(business.visitorUsage);
  await tx.delete(verification);
  await tx.delete(rateLimit); // the attempts of sign-in, with the addresses (R111)

  const realAdmins = tx
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.role, "admin"), eq(user.demo, false)));
  await tx.delete(session).where(notInArray(session.userId, realAdmins));
  await tx.delete(account).where(notInArray(account.userId, realAdmins));
  await tx.delete(user).where(or(ne(user.role, "admin"), eq(user.demo, true)));
  // R111: the sessions that stay say nothing of where they came from
  await tx.update(session).set({ ipAddress: null, userAgent: null });
}

async function write(tx: Writer, now: Date) {
  const example = buildExample(now);
  await tx.insert(user).values(
    (["admin", "barber"] as const).map((role) => ({
      ...demoUsers[role],
      role,
      demo: true,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    })),
  );
  await tx.insert(business.service).values(example.services);
  const caio = example.barbers[0].id;
  await tx.insert(business.barber).values(
    example.barbers.map((barber) => ({
      ...barber,
      userId: barber.id === caio ? demoUsers.barber.id : null,
    })),
  );
  await tx.insert(business.workingHours).values(example.workingHours);
  await tx.insert(business.appointment).values(example.appointments);
  await tx.insert(business.appointmentEvent).values(
    example.events.map((event) => ({
      ...event,
      userId: event.actor === "admin" ? demoUsers.admin.id : null,
    })),
  );
  await tx.insert(business.notification).values(example.notices);
  await tx.insert(business.timeOff).values(example.timeOff);
}
