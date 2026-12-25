"use server";

// Public POST endpoints. Who acts comes from the session, never from the arguments, and
// src/server/booking/change-status.ts treats the id, the reason and the result as untrusted.
import { requireViewer } from "@/app/_auth/require-viewer";
import { locales, rootLocale } from "@/i18n/locales";
import { wallClock, weekdayOf } from "@/server/booking/calendar";
import {
  cancelByShop,
  completeAppointment,
  correctResult,
  recordNoShow,
  type ReasonError,
} from "@/server/booking/change-status";
import { getDb } from "@/server/db/client";

const route = "/equipe/agenda/[id]";
const { agenda, booking } = locales[rootLocale].dict;

export type ActionAnswer = { status: "done" | "too_early" | "state_changed" | "not_found" };
export type CancelAnswer =
  | { status: "state_changed" | "not_found" }
  | { status: "invalid"; error: ReasonError }
  | { status: "done"; messages: { channel: "whatsapp" | "email"; text: string }[] };

export async function completeAction(id: string): Promise<ActionAnswer> {
  const now = new Date(); // R79: before the checks, which also take time
  const viewer = await requireViewer(route);
  const { status } = await completeAppointment(getDb(), viewer, id, now);
  return { status };
}

export async function noShowAction(id: string): Promise<ActionAnswer> {
  const now = new Date();
  const viewer = await requireViewer(route);
  const { status } = await recordNoShow(getDb(), viewer, id, now);
  return { status };
}

const adminOnly = ["admin"] as const;
export async function correctAction(
  id: string,
  to: "completed" | "no_show",
): Promise<ActionAnswer> {
  const viewer = await requireViewer(route, adminOnly); // R35
  const { status } = await correctResult(getDb(), viewer, id, to);
  // The role was checked above, and once more there
  return { status: status === "not_allowed" ? "not_found" : status };
}

export async function cancelAction(id: string, reason: string): Promise<CancelAnswer> {
  const viewer = await requireViewer(route);
  const result = await cancelByShop(getDb(), viewer, id, reason);
  if (result.status !== "done") return result;

  // R32: the message that the customer would get
  const { firstWord, serviceName, barberName, startsAt, channels } = result.notice;
  const { date, time } = wallClock(startsAt);
  const day = booking.longDate(weekdayOf(date), date);
  const text = agenda.canceledMessage(firstWord, serviceName, barberName, day, time);
  return { status: "done", messages: channels.map((channel) => ({ channel, text })) };
}
