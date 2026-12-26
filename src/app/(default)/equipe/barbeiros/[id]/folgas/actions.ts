"use server";

// Public POST endpoints: each one checks that who asks is the admin, and time-off.ts checks it
// again. The values, the ids that were seen and the ids of the address are all untrusted
import { refresh, revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { requireViewer } from "@/app/_auth/require-viewer";
import { locales, rootLocale } from "@/i18n/locales";
import {
  createTimeOff,
  previewTimeOff,
  removeTimeOff,
  type AffectedAppointment,
} from "@/server/booking/time-off";
import {
  earliestTimeOff,
  latestTimeOff,
  type PeriodErrors,
  type TimeOffInput,
  type TimeOffPeriod,
} from "@/server/booking/time-off-period";
import { getDb } from "@/server/db/client";
import {
  appointmentLine,
  fullDay,
  wallPeriodText,
  type AppointmentLine,
} from "../../../time-off-view";

const route = "/equipe/barbeiros/[id]/folgas/nova";
const adminOnly = ["admin"] as const;
const text = locales[rootLocale].dict.timeOff.form;

export type Field = keyof PeriodErrors;
export type TimeOffAnswer =
  | { status: "invalid"; errors: Partial<Record<Field, string>> }
  | { status: "overlaps" | "barber_unavailable" }
  | Checked;
// What the admin confirms, already in words
export type Checked = {
  status: "preview" | "changed";
  period: string;
  summary: string;
  submit: string;
  appointments: AppointmentLine[];
};

// An argument of an action may be anything, not only what the screen sends
const inputOf = (values: unknown): TimeOffInput =>
  typeof values === "object" && values ? (values as TimeOffInput) : { kind: undefined };

function messages(errors: PeriodErrors, now: Date) {
  const said: Partial<Record<Field, string>> = {};
  for (const [field, error] of Object.entries(errors) as [Field, PeriodErrors[Field]][]) {
    if (!error) continue;
    if (field === "kind") said[field] = text.errors.kind;
    else if (error === "invalid") {
      const time = field === "start" || field === "end";
      said[field] = text.errors.invalid[time ? "time" : "date"];
    } else if (error === "too_soon") {
      said[field] = text.errors.too_soon(fullDay(earliestTimeOff(now)));
    } else if (error === "too_far") {
      said[field] = text.errors.too_far(fullDay(latestTimeOff(now)));
    } else said[field] = text.errors[error];
  }
  return said;
}

function checked(
  status: Checked["status"],
  { from, to }: TimeOffPeriod,
  rows: AffectedAppointment[],
): Checked {
  const count = rows.length;
  return {
    status,
    period: wallPeriodText(from, to),
    summary: count ? text.willCancel(count) : text.none,
    submit: text.submit(count),
    appointments: rows.map(appointmentLine),
  };
}

export async function previewTimeOffAction(
  barberId: string,
  values: unknown,
): Promise<TimeOffAnswer> {
  const now = new Date();
  const viewer = await requireViewer(route, adminOnly, "visitor");
  const result = await previewTimeOff(getDb(), viewer, barberId, inputOf(values), now);
  if (result.status === "invalid") {
    return { status: "invalid", errors: messages(result.errors, now) };
  }
  if (result.status !== "preview") {
    return { status: result.status === "overlaps" ? "overlaps" : "barber_unavailable" };
  }
  return checked("preview", result.period, result.appointments);
}

export async function createTimeOffAction(
  barberId: string,
  values: unknown,
  seen: unknown,
): Promise<TimeOffAnswer> {
  const now = new Date(); // R86: before the checks, which also take time
  const viewer = await requireViewer(route, adminOnly, "visitor");
  const result = await createTimeOff(getDb(), viewer, barberId, inputOf(values), seen, now);
  if (result.status === "invalid") {
    return { status: "invalid", errors: messages(result.errors, now) };
  }
  if (result.status === "changed") {
    return checked("changed", result.period, result.appointments);
  }
  if (result.status !== "created") {
    return { status: result.status === "overlaps" ? "overlaps" : "barber_unavailable" };
  }
  revalidatePath("/equipe", "layout");
  // Only a number goes into the address. Replaces the form, which "back" would show again
  redirect(`/equipe/barbeiros/${barberId}?folga=${result.canceled}`, RedirectType.replace);
}

export async function removeTimeOffAction(barberId: string, id: string) {
  const now = new Date();
  const viewer = await requireViewer("/equipe/barbeiros/[id]", adminOnly, "visitor");
  const { status } = await removeTimeOff(getDb(), viewer, barberId, id, now);
  refresh();
  return { status: status === "not_allowed" ? ("not_found" as const) : status };
}
