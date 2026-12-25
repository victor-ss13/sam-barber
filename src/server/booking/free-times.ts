// The start times offered on one day (R24, R58, R59, R60). Pure function, no database.
import type { Period } from "../staff/schedule";
import { isBookableDate, wallClock } from "./calendar";

const slotMinutes = 15; // R24

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const toTime = (minutes: number) =>
  [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, "0")).join(":");

// R60: 09:00-12:00 and 12:00-18:00 are one period, 09:00-18:00
function joinTouching(periods: Period[]): Period[] {
  const joined: Period[] = [];
  for (const period of periods.toSorted((a, b) => a.start.localeCompare(b.start))) {
    const last = joined.at(-1);
    if (last?.end === period.start) last.end = period.end;
    else joined.push({ ...period });
  }
  return joined;
}

export type DayRequest = {
  periods: Period[]; // the working hours of that weekday
  durationMinutes: number;
  date: string;
  now: Date;
};

export function freeTimes({ periods, durationMinutes, date, now }: DayRequest): string[] {
  if (!isBookableDate(date, now)) return [];

  const starts: string[] = [];
  for (const { start, end } of joinTouching(periods)) {
    const lastStart = toMinutes(end) - durationMinutes;
    for (let at = toMinutes(start); at <= lastStart; at += slotMinutes) starts.push(toTime(at));
  }

  // Slice 4: the times taken by appointments (R5) are removed here.

  // R58: the current minute has already started, so it is out too
  const clock = wallClock(now);
  return date === clock.date ? starts.filter((time) => time > clock.time) : starts;
}
