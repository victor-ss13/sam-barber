// What the staff does with an appointment: cancel, complete, record a no-show and correct
// (R9 to R11, R15 to R18, R22, R35, R77 to R80, section 4). Four operations, one transaction.
import { and, eq, sql } from "drizzle-orm";
import type { Viewer } from "../auth/viewer";
import {
  appointment,
  appointmentEvent,
  barber,
  notification,
  type AppointmentStatus,
} from "../db/business-schema";
import { withoutDetails } from "../db/errors";
import { isId } from "../input";
import { visibleTo } from "./agenda";
import { firstWordOf } from "./mask";
import type { Database, Reader } from "./offer";

export const maxReasonLength = 500; // R78

export type ReasonError = "required" | "too_long" | "control_chars";
// What the notice says. The reason (R18) and the link are not here: the staff never sees the link,
// and the server does not have it either, only its hash
export type CancelNotice = {
  firstWord: string;
  serviceName: string;
  barberName: string;
  startsAt: Date;
  channels: ("whatsapp" | "email")[];
};

type Refusal =
  | { status: "not_found" } // R75: malformed, unknown and of another barber
  | { status: "state_changed" }; // R80, and any transition that is not in section 4
export type ResultOutcome = Refusal | { status: "done" } | { status: "too_early" };
export type CorrectionOutcome = Refusal | { status: "done" } | { status: "not_allowed" };
export type CancelOutcome =
  Refusal | { status: "done"; notice: CancelNotice } | { status: "invalid"; error: ReasonError };

// R78. Counted as the database counts it: after the trim, by character and not by UTF-16 unit
export function parseReason(
  input: unknown,
): { ok: true; reason: string } | { ok: false; error: ReasonError } {
  // A form sends each line break as \r\n, which would count twice
  const reason =
    typeof input === "string" ? input.replace(/\r\n?/g, "\n").trim().normalize("NFC") : "";
  if (!reason) return { ok: false, error: "required" };
  if ([...reason].length > maxReasonLength) return { ok: false, error: "too_long" };
  // Postgres refuses \0. Of the control characters, only the line break and the tab are text
  if (/[^\P{Cc}\n\t]/u.test(reason)) return { ok: false, error: "control_chars" };
  return { ok: true, reason };
}

// R15 is in the WHERE of the lock, not in an "if" after it: the row of another barber is neither
// read nor locked. "of": without it, Postgres would lock the barber too, in the opposite order of
// book() and setBarberActive()
export const lockForStaff = (tx: Reader, viewer: Viewer, id: string) =>
  tx
    .select({
      id: appointment.id,
      status: appointment.status,
      startsAt: appointment.startsAt,
      serviceName: appointment.serviceName,
      barberName: barber.name,
      firstName: appointment.customerFirstName,
      hasEmail: sql<boolean>`${appointment.customerEmail} is not null`,
    })
    .from(appointment)
    .innerJoin(barber, eq(barber.id, appointment.barberId))
    .where(and(eq(appointment.id, id), visibleTo(viewer)))
    .for("update", { of: appointment });
type Locked = Awaited<ReturnType<typeof lockForStaff>>[number];
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

type Change<Extra> = {
  from: readonly AppointmentStatus[];
  to: "canceled_by_shop" | "completed" | "no_show";
  reason?: string;
  // Another condition, after the one of the state. An answer here refuses the change
  refuse?: (row: Locked) => Extra | null;
  // Written in the same transaction, after the event
  alsoWrite?: (tx: Transaction, row: Locked) => Promise<unknown>;
};

async function change<Extra = never>(
  db: Database,
  viewer: Viewer,
  id: string,
  { from, to, reason, refuse, alsoWrite }: Change<Extra>,
): Promise<Refusal | Extra | { status: "done"; row: Locked }> {
  if (!isId(id)) return { status: "not_found" };
  try {
    return await db.transaction(async (tx) => {
      // Simultaneous requests, also the one of the customer, form a queue on this row, and each
      // one reads the state that the one before left. It is the only lock taken
      const [row] = await lockForStaff(tx, viewer, id);
      if (!row) return { status: "not_found" };
      // R80: the same answer as the first time, and nothing is written, not even another reason
      if (row.status === to) return { status: "done", row };
      if (!from.includes(row.status)) return { status: "state_changed" };
      const refused = refuse?.(row);
      if (refused) return refused;

      await tx
        .update(appointment)
        .set({ status: to, ...(reason ? { cancelReason: reason } : {}) })
        .where(eq(appointment.id, row.id));
      await tx.insert(appointmentEvent).values({
        appointmentId: row.id,
        fromStatus: row.status,
        toStatus: to,
        actor: viewer.role,
        userId: viewer.userId,
        // The default, now(), is the start of the transaction: before the wait in the queue, so
        // the events of one appointment could end up in the wrong order
        createdAt: sql`clock_timestamp()`,
      });
      await alsoWrite?.(tx, row);
      return { status: "done", row };
    });
  } catch (error) {
    // The detail of a refusal carries the whole row, now with the reason too
    throw withoutDetails(error);
  }
}

const channelsOf = ({ hasEmail }: Locked): CancelNotice["channels"] =>
  hasEmail ? ["whatsapp", "email"] : ["whatsapp"]; // R14

const hasStarted = (startsAt: Date, now: Date) => now.getTime() >= startsAt.getTime(); // R79

// What the screen offers to each person. It is not the protection: every operation below checks
// again, with the row locked
export type StaffOptions =
  | "result_later" // only cancel, until the start
  | "result_now" // complete, no-show or cancel
  | "correct" // R35
  | "ask_admin"
  | "none";
export function staffOptions(
  role: Viewer["role"],
  { status, startsAt }: { status: AppointmentStatus; startsAt: Date },
  now: Date,
): StaffOptions {
  if (status === "scheduled") return hasStarted(startsAt, now) ? "result_now" : "result_later";
  if (status === "completed" || status === "no_show") {
    return role === "admin" ? "correct" : "ask_admin";
  }
  return "none";
}

// R9, R10, R16, R17 and R77: no deadline, so it does not look at the clock
export async function cancelByShop(
  db: Database,
  viewer: Viewer,
  id: string,
  input: unknown,
): Promise<CancelOutcome> {
  // Before the row is read, so that an invalid reason has the same answer for every id (R75)
  const parsed = parseReason(input);
  if (!parsed.ok) return { status: "invalid", error: parsed.error };

  const result = await change(db, viewer, id, {
    from: ["scheduled"],
    to: "canceled_by_shop",
    reason: parsed.reason,
    alsoWrite: (tx, row) =>
      tx.insert(notification).values(
        channelsOf(row).map((channel) => ({
          appointmentId: row.id,
          channel,
          kind: "canceled" as const,
          status: "simulated" as const, // R32
        })),
      ),
  });
  if (result.status !== "done") return result;
  const { firstName, serviceName, barberName, startsAt } = result.row;
  return {
    status: "done",
    notice: {
      firstWord: firstWordOf(firstName),
      serviceName,
      barberName,
      startsAt,
      channels: channelsOf(result.row),
    },
  };
}

// R11, R22 and R79. "now" is when the request arrived
async function setResult(
  db: Database,
  viewer: Viewer,
  id: string,
  to: "completed" | "no_show",
  now: Date,
): Promise<ResultOutcome> {
  const result = await change(db, viewer, id, {
    // Not from the other result: that is a correction, only for the admin (R35)
    from: ["scheduled"],
    to,
    refuse: ({ startsAt }) => (hasStarted(startsAt, now) ? null : { status: "too_early" as const }),
  });
  return result.status === "done" ? { status: "done" } : result;
}
export const completeAppointment = (db: Database, viewer: Viewer, id: string, now: Date) =>
  setResult(db, viewer, id, "completed", now);
export const recordNoShow = (db: Database, viewer: Viewer, id: string, now: Date) =>
  setResult(db, viewer, id, "no_show", now);

// R35. It says the result it wants, and not "the other one": repeating the request (R80) would
// undo the correction
export async function correctResult(
  db: Database,
  viewer: Viewer,
  id: string,
  to: "completed" | "no_show",
): Promise<CorrectionOutcome> {
  if (viewer.role !== "admin") return { status: "not_allowed" };
  // It comes from the browser, where the type proves nothing: "scheduled" would reopen it
  if (to !== "completed" && to !== "no_show") return { status: "not_found" };
  const result = await change(db, viewer, id, {
    from: [to === "completed" ? "no_show" : "completed"],
    to,
  });
  return result.status === "done" ? { status: "done" } : result;
}
