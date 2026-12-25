// What step 3 shows out of the 31 days (R59). Pure functions.
import type { DayTimes } from "@/server/booking/offer";

const weekLength = 7;

export type WeekView = {
  days: DayTimes[];
  selected: DayTimes | null; // null: the day asked for has no free time
  problem: "invalid_day" | "no_times" | null;
  previous: string | null; // the day to open in that week; null at the limits of R59
  next: string | null;
};

// null: no free time in the whole period
export function openWeek(days: DayTimes[], asked: string | undefined): WeekView | null {
  const firstFree = days.findIndex((day) => day.times.length > 0);
  if (firstFree < 0) return null;

  // Malformed or outside R59: it is not in the list, and the first free day is shown instead
  const found = asked === undefined ? firstFree : days.findIndex((day) => day.date === asked);
  const index = found < 0 ? firstFree : found;
  const hasTimes = days[index].times.length > 0;

  // Weeks are counted from today, so the first one always has seven days ahead
  const start = index - (index % weekLength);
  const weekAt = (from: number) => days.slice(Math.max(from, 0), Math.max(from + weekLength, 0));
  const target = (from: number) => {
    const week = weekAt(from);
    return (week.find((day) => day.times.length > 0) ?? week[0])?.date ?? null;
  };

  return {
    days: weekAt(start),
    selected: hasTimes ? days[index] : null,
    problem: found < 0 ? "invalid_day" : hasTimes ? null : "no_times",
    previous: target(start - weekLength),
    next: target(start + weekLength),
  };
}

export function groupTimes(times: string[]) {
  return [
    { part: "morning" as const, times: times.filter((time) => time < "12:00") },
    { part: "afternoon" as const, times: times.filter((t) => t >= "12:00" && t < "18:00") },
    { part: "evening" as const, times: times.filter((time) => time >= "18:00") },
  ].filter((group) => group.times.length > 0);
}
