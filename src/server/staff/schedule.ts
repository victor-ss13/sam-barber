// R52: the weekly working hours. Pure functions, no database.
import { z } from "zod";

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday
export type Period = { start: string; end: string }; // "HH:MM", wall clock in São Paulo (R29)

export type ScheduleError = {
  weekday: number | null; // null: the whole schedule is malformed
  period: number | null; // index in what was sent; null: the whole day
  field: "start" | "end" | null;
  code:
    "malformed" | "too_many" | "incomplete" | "invalid_time" | "end_not_after_start" | "overlap";
};

export type ScheduleRow = { weekday: number; position: number; startsAt: string; endsAt: string };

export const maxPeriodsPerDay = 2;

// Quarter hours from 00:00 to 23:45. "24:00" is refused: an <input type="time"> cannot show it
const time = /^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/;
export const isTime = (value: string) => time.test(value);

// All seven days must be sent. A missing day is invalid data, never "does not work"
const shape = z
  .array(
    z.object({
      weekday: z.number().int().min(0).max(6),
      periods: z.array(z.object({ start: z.string(), end: z.string() })),
    }),
  )
  .length(7)
  .refine((days) => new Set(days.map((day) => day.weekday)).size === 7);

export type ScheduleInput = z.input<typeof shape>;

export function parseSchedule(
  input: unknown,
): { ok: true; rows: ScheduleRow[] } | { ok: false; errors: ScheduleError[] } {
  const parsed = shape.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      errors: [{ weekday: null, period: null, field: null, code: "malformed" }],
    };
  }

  const errors: ScheduleError[] = [];
  const rows: ScheduleRow[] = [];

  for (const { weekday, periods } of parsed.data) {
    if (periods.length > maxPeriodsPerDay) {
      errors.push({ weekday, period: null, field: null, code: "too_many" });
      continue;
    }
    const filled: (Period & { index: number })[] = [];
    periods.forEach(({ start, end }, index) => {
      const at = (field: "start" | "end" | null, code: ScheduleError["code"]) =>
        errors.push({ weekday, period: index, field, code });
      // Both empty: the person did not use this period
      if (start === "" && end === "") return;
      if (start === "") return at("start", "incomplete");
      if (end === "") return at("end", "incomplete");
      if (!isTime(start)) return at("start", "invalid_time");
      if (!isTime(end)) return at("end", "invalid_time");
      // "HH:MM" with two digits sorts as text in the order of the clock
      if (end <= start) return at("end", "end_not_after_start");
      filled.push({ start, end, index });
    });

    // Position follows the clock, whatever the order of the fields
    filled.sort((a, b) => a.start.localeCompare(b.start));
    filled.forEach(({ start, end, index }, position) => {
      // Touching periods (12:00 and 12:00) do not overlap
      if (position > 0 && start < filled[position - 1].end) {
        errors.push({ weekday, period: index, field: "start", code: "overlap" });
      }
      rows.push({ weekday, position: position + 1, startsAt: start, endsAt: end });
    });
  }

  return errors.length ? { ok: false, errors } : { ok: true, rows };
}
