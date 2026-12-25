// Dates and times of the shop (R19, R29, R59). Pure functions, no database.
// A date is "YYYY-MM-DD" and a time is "HH:MM", always as the clock on the wall in São Paulo.
// Both sort as text in the order of time.
import type { Weekday } from "../staff/schedule";

const bookingDays = 30; // R19

// The published server runs in UTC. The zone is always explicit here, and its rules come from the
// database of the runtime: the offset is never written by hand.
const saoPaulo = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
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

// R59: from today to today plus 30, both included
export function bookableDates(now: Date): string[] {
  const today = wallClock(now).date;
  return Array.from({ length: bookingDays + 1 }, (_, days) => addDays(today, days));
}

// The date comes from the address bar. Looking it up in the list also refuses malformed text and
// days that do not exist, such as 2027-02-30, which a comparison of texts would let through.
export const isBookableDate = (date: string, now: Date) => bookableDates(now).includes(date);
