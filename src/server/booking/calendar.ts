// Dates and times of the shop (R19, R29, R59). Pure functions, no database.
// A date is "YYYY-MM-DD" and a time is "HH:MM", always as the clock on the wall in São Paulo.
// Both sort as text in the order of time.
import type { Weekday } from "../staff/schedule";

const bookingDays = 30; // R19
export const timeZone = "America/Sao_Paulo"; // R29
const cancelNoticeMs = 2 * 60 * 60 * 1000; // R6

// The published server runs in UTC. The zone is always explicit here, and its rules come from the
// database of the runtime: the offset is never written by hand.
const saoPaulo = new Intl.DateTimeFormat("en-CA", {
  timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function wallClock(now: Date): { date: string; time: string } {
  const part = Object.fromEntries(saoPaulo.formatToParts(now).map((p) => [p.type, p.value]));
  return { date: `${part.year}-${part.month}-${part.day}`, time: `${part.hour}:${part.minute}` };
}

// A date without a time has no zone. UTC is only a neutral calendar for the arithmetic: the
// methods without "UTC" in the name would use the zone of the process.
const calendarDay = (date: string) => new Date(`${date}T00:00:00Z`);

export function addDays(date: string, days: number): string {
  const day = calendarDay(date);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

export const weekdayOf = (date: string) => calendarDay(date).getUTCDay() as Weekday;

// A real date of this millennium. Postgres would answer 2027-02-30 or the year 0000 with an error
export function isDate(text: string): boolean {
  if (!/^2\d{3}-\d{2}-\d{2}$/.test(text)) return false;
  const day = calendarDay(text);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text);
}

// R72: the day of the agenda, from the address bar. Without a date it is today. Anything that is
// not one real date, also a repeated parameter, is today too, and the screen says so
export function agendaDay(param: string | string[] | undefined, now: Date) {
  if (typeof param === "string" && isDate(param)) return { date: param, invalid: false };
  return { date: wallClock(now).date, invalid: param !== undefined };
}

// The days next to one of the agenda. null at the limits of isDate: no link leads to a date that
// the agenda itself refuses
export function neighborDays(date: string) {
  const [previous, next] = [-1, 1].map((step) => addDays(date, step));
  return { previous: isDate(previous) ? previous : null, next: isDate(next) ? next : null };
}

// Quarter hours from 00:00 to 23:45 (R24)
export const isSlotTime = (text: string) => /^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/.test(text);

// R20: too late to cancel by the link. With exactly 2 hours left, it is still possible (R6)
export const isShortNotice = (startsAt: Date, now: Date) =>
  startsAt.getTime() - now.getTime() < cancelNoticeMs;

// The last instant at which the customer can cancel (R6)
export const cancelDeadline = (startsAt: Date) => new Date(startsAt.getTime() - cancelNoticeMs);

// R59: from today to today plus 30, both included
export function bookableDates(now: Date): string[] {
  const today = wallClock(now).date;
  return Array.from({ length: bookingDays + 1 }, (_, days) => addDays(today, days));
}

// The date comes from the address bar. Looking it up in the list also refuses malformed text and
// days that do not exist, such as 2027-02-30, which a comparison of texts would let through.
export const isBookableDate = (date: string, now: Date) => bookableDates(now).includes(date);
