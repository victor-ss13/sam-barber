// A shift (jornada) is a way of filling in the working hours: the weekdays that have the same
// hours. It is never stored. The database keeps the hours per day, and parseSchedule still
// decides what is accepted (R52). Pure functions, no database.
import { z } from "zod";
import { isTime, type Period, type ScheduleInput, type Weekday } from "./schedule";

// Two touching periods are a break that starts and ends at the same time
export type Shift = { days: Weekday[]; start: string; end: string; break: Period | null };

export type ShiftField = "days" | "start" | "end" | "breakStart" | "breakEnd";

export type ShiftError =
  | { shift: null; field: null; code: "malformed" } // what was sent is not a list of shifts
  | {
      shift: number; // index in what was sent
      field: ShiftField;
      code:
        | "no_days"
        | "repeated_day"
        | "incomplete"
        | "invalid_time"
        | "end_not_after_start"
        | "break_inverted"
        | "break_outside";
    };

export const maxShifts = 7;

const allDays: Weekday[] = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const weekday = z.literal([0, 1, 2, 3, 4, 5, 6]);

// A form with nothing filled in still sends one blank shift. An empty list, or a field that is
// not here, is invalid data, never "does not work"
const shape = z
  .array(
    z.object({
      days: z.array(weekday).refine((days) => new Set(days).size === days.length),
      start: z.string(),
      end: z.string(),
      break: z.object({ start: z.string(), end: z.string() }).nullable(),
    }),
  )
  .min(1)
  .max(maxShifts);

export function hoursFromShifts(
  input: unknown,
): { ok: true; hours: ScheduleInput } | { ok: false; errors: ShiftError[] } {
  const parsed = shape.safeParse(input);
  if (!parsed.success) {
    return { ok: false, errors: [{ shift: null, field: null, code: "malformed" }] };
  }

  const errors: ShiftError[] = [];
  const periodsOf = new Map<Weekday, Period[]>();

  parsed.data.forEach(({ days, start, end, break: pause }, shift) => {
    if (!days.length && !start && !end && !pause?.start && !pause?.end) return;

    if (!days.length) errors.push({ shift, field: "days", code: "no_days" });
    if (days.some((day) => periodsOf.has(day))) {
      errors.push({ shift, field: "days", code: "repeated_day" });
    }
    errors.push(...timeErrors(start, end, pause).map((error) => ({ shift, ...error })));

    const periods = pause
      ? [
          { start, end: pause.start },
          { start: pause.end, end },
        ]
      : [{ start, end }];
    for (const day of days) periodsOf.set(day, periods);
  });

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    hours: allDays.map((day) => ({ weekday: day, periods: periodsOf.get(day) ?? [] })),
  };
}

type TimeError = Omit<Extract<ShiftError, { shift: number }>, "shift">;

// The same rules of parseSchedule, said in the fields of the shift
function timeErrors(start: string, end: string, pause: Period | null): TimeError[] {
  const times: [ShiftField, string][] = [
    ["start", start],
    ["end", end],
  ];
  if (pause) times.push(["breakStart", pause.start], ["breakEnd", pause.end]);

  const wrong = times.flatMap(([field, time]): TimeError[] =>
    time === ""
      ? [{ field, code: "incomplete" }]
      : isTime(time)
        ? []
        : [{ field, code: "invalid_time" }],
  );
  // Comparing only makes sense when every time is right. One error is enough from here on
  if (wrong.length) return wrong;
  if (end <= start) return [{ field: "end", code: "end_not_after_start" }];
  if (!pause) return [];
  if (pause.end < pause.start) return [{ field: "breakEnd", code: "break_inverted" }];
  if (pause.start <= start || pause.start >= end) {
    return [{ field: "breakStart", code: "break_outside" }];
  }
  return pause.end >= end ? [{ field: "breakEnd", code: "break_outside" }] : [];
}

// To open the edition: the days with the same periods go together. Who works on no day gets the
// same blank shift as a new barber
export function shiftsFromHours(hours: { weekday: Weekday; periods: Period[] }[]): Shift[] {
  const shifts = new Map<string, Shift>();
  for (const day of allDays) {
    const [first, second] = hours.find(({ weekday }) => weekday === day)?.periods ?? [];
    if (!first) continue;
    const shift = {
      start: first.start,
      end: (second ?? first).end,
      break: second ? { start: first.end, end: second.start } : null,
    };
    const key = JSON.stringify(shift);
    const same = shifts.get(key);
    if (same) same.days.push(day);
    else shifts.set(key, { days: [day], ...shift });
  }
  return shifts.size ? [...shifts.values()] : [{ days: [], start: "", end: "", break: null }];
}
