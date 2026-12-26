// The period of a time off, as the admin asks for it (R7, R85, R86). Pure functions, no database.
// Everything is a date or a time on the wall in São Paulo; Postgres turns it into instants later.
import { addDays, isDate, isSlotTime, wallClock } from "./calendar";

const noticeDays = 14; // R7 and R86
const maxAheadDays = 365; // R85
export const maxWholeDays = 90; // R85

export type TimeOffInput = {
  kind: unknown; // "days": whole days; "part": a period inside one day
  firstDay?: unknown;
  lastDay?: unknown;
  day?: unknown;
  start?: unknown;
  end?: unknown;
};
type Moment = { date: string; time: string };
export type TimeOffPeriod = { kind: "days" | "part"; from: Moment; to: Moment };

export type PeriodError =
  | "required"
  | "invalid"
  | "before_first"
  | "too_long"
  | "end_not_after_start"
  | "too_soon"
  | "too_far";
export type PeriodErrors = Partial<
  Record<"kind" | "firstDay" | "lastDay" | "day" | "start" | "end", PeriodError>
>;

const text = (value: unknown) => (typeof value === "string" ? value : "");
const check = (value: string, valid: (value: string) => boolean): PeriodError | undefined =>
  !value ? "required" : valid(value) ? undefined : "invalid";

// Only what does not depend on the clock, so that a repeated submission is still recognized after
// the deadline of R86 has passed
export function parsePeriod(
  input: TimeOffInput,
): { ok: true; period: TimeOffPeriod } | { ok: false; errors: PeriodErrors } {
  if (input.kind === "days") {
    const [first, last] = [text(input.firstDay), text(input.lastDay)];
    const errors: PeriodErrors = {
      firstDay: check(first, isDate),
      lastDay: check(last, isDate),
    };
    if (!errors.firstDay && !errors.lastDay) {
      if (last < first) errors.lastDay = "before_first";
      else if (last > addDays(first, maxWholeDays - 1)) errors.lastDay = "too_long";
    }
    if (errors.firstDay || errors.lastDay) return { ok: false, errors };
    const to = { date: addDays(last, 1), time: "00:00" }; // the midnight after the last day
    return { ok: true, period: { kind: "days", from: { date: first, time: "00:00" }, to } };
  }

  if (input.kind === "part") {
    const [day, start, end] = [text(input.day), text(input.start), text(input.end)];
    const errors: PeriodErrors = {
      day: check(day, isDate),
      start: check(start, isSlotTime),
      end: check(end, isSlotTime),
    };
    if (!errors.start && !errors.end && end <= start) errors.end = "end_not_after_start";
    if (errors.day || errors.start || errors.end) return { ok: false, errors };
    const from = { date: day, time: start };
    return { ok: true, period: { kind: "part", from, to: { date: day, time: end } } };
  }

  return { ok: false, errors: { kind: "invalid" } };
}

// R86: the first day that a new time off may have
export const earliestTimeOff = (now: Date) => addDays(wallClock(now).date, noticeDays);
export const latestTimeOff = (now: Date) => addDays(wallClock(now).date, maxAheadDays);

export function noticeError({ kind, from }: TimeOffPeriod, now: Date): PeriodErrors | null {
  const field = kind === "days" ? "firstDay" : "day";
  if (from.date < earliestTimeOff(now)) return { [field]: "too_soon" };
  if (from.date > latestTimeOff(now)) return { [field]: "too_far" };
  return null;
}
