// The start times offered on one day (R5, R24, R58, R59, R60). Pure function, no database.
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

// R60 and R91: the whole service inside one period, also one made of two that touch
export const fitsInHours = (periods: Period[], time: string, durationMinutes: number) =>
  joinTouching(periods).some(
    ({ start, end }) =>
      toMinutes(start) <= toMinutes(time) && toMinutes(time) + durationMinutes <= toMinutes(end),
  );

export type DayRequest = {
  periods: Period[]; // the working hours of that weekday
  busy: Period[]; // what the appointments of that day already take
  durationMinutes: number;
  date: string;
  now: Date;
};

export function freeTimes({ periods, busy, durationMinutes, date, now }: DayRequest): string[] {
  if (!isBookableDate(date, now)) return [];

  const taken = busy.map(({ start, end }) => [toMinutes(start), toMinutes(end)]);
  const starts: string[] = [];
  for (const { start, end } of joinTouching(periods)) {
    const lastStart = toMinutes(end) - durationMinutes;
    for (let at = toMinutes(start); at <= lastStart; at += slotMinutes) {
      // R5: the whole service must fit, not only its start. Touching an appointment is fine
      const free = taken.every(([from, to]) => at + durationMinutes <= from || at >= to);
      if (free) starts.push(toTime(at));
    }
  }

  // R58: the current minute has already started, so it is out too
  const clock = wallClock(now);
  return date === clock.date ? starts.filter((time) => time > clock.time) : starts;
}
