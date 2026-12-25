import { describe, expect, test } from "vitest";
import { parseSchedule, type Period, type Weekday } from "@/server/staff/schedule";
import { hoursFromShifts, shiftsFromHours, type Shift } from "@/server/staff/shifts";

const shift = (days: number[], start = "", end = "", pause?: [string, string]): Shift => ({
  days: days as Weekday[],
  start,
  end,
  break: pause ? { start: pause[0], end: pause[1] } : null,
});

// Always the same numbers, so a failure can be repeated (mulberry32)
function random(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return (below: number) => Math.floor(next() * below);
}
const quarter = (n: number) =>
  `${String(Math.floor(n / 4)).padStart(2, "0")}:${String((n % 4) * 15).padStart(2, "0")}`;

describe("R52: from the stored days to shifts and back", () => {
  test("R52: 500 valid schedules come back identical", () => {
    const pick = random(52);
    const seen = { empty: 0, touching: 0, full: 0, grouped: 0 };

    for (let n = 0; n < 500; n++) {
      // Few different days, so that some of them are equal and share a shift
      const models = Array.from({ length: 1 + pick(7) }, (): Period[] => {
        const count = pick(3);
        if (!count) return [];
        const [a, b, c, d] = Array.from({ length: 40 }, () => pick(96))
          .filter((value, index, all) => all.indexOf(value) === index)
          .slice(0, 4)
          .sort((x, y) => x - y)
          .map(quarter);
        if (count === 1) return [{ start: a, end: b }];
        const touching = pick(3) === 0;
        return [
          { start: a, end: b },
          { start: touching ? b : c, end: d },
        ];
      });
      const hours = ([0, 1, 2, 3, 4, 5, 6] as const).map((weekday) => ({
        weekday,
        periods: models[pick(models.length)],
      }));
      const before = parseSchedule(hours);
      if (!before.ok) throw new Error(`invalid case ${n}`);

      const shifts = shiftsFromHours(hours);
      const back = hoursFromShifts(shifts);
      if (!back.ok) throw new Error(`refused case ${n}: ${JSON.stringify(shifts)}`);
      expect([...back.hours].sort((x, y) => x.weekday - y.weekday)).toEqual(hours);

      const working = hours.filter(({ periods }) => periods.length);
      expect(shifts.flatMap(({ days }) => days).sort()).toEqual(working.map((d) => d.weekday));
      if (!working.length) seen.empty++;
      if (working.length === 7) seen.full++;
      if (working.some(({ periods: [x, y] }) => y && x.end === y.start)) seen.touching++;
      if (working.length && shifts.length < working.length) seen.grouped++;
    }
    // The cases really cover what matters
    for (const [kind, count] of Object.entries(seen)) expect(count, kind).toBeGreaterThan(5);
  });

  test("R52: what the shifts accept, parseSchedule accepts, and the other way around", () => {
    const pick = random(7);
    const times = ["", "08:00", "09:00", "09:10", "12:00", "13:00", "18:00", "24:00"];
    const time = () => times[pick(times.length)];
    let accepted = 0;
    for (let n = 0; n < 3000; n++) {
      const one = shift([1], time(), time(), pick(2) ? [time(), time()] : undefined);
      const { start, end, break: pause } = one;
      const result = hoursFromShifts([one]);
      if (result.ok) accepted++;
      const direct = parseSchedule(
        [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          weekday,
          periods:
            weekday !== 1
              ? []
              : pause
                ? [
                    { start, end: pause.start },
                    { start: pause.end, end },
                  ]
                : [{ start, end }],
        })),
      );
      // Two cases parseSchedule reads in another way: a period left blank is no period, and
      // periods in the wrong order are put in order. A shift says both are mistakes
      const blankPeriod = pause ? (!start && !pause.start) || (!pause.end && !end) : !start && !end;
      const swapped = pause !== null && pause.end < pause.start;
      if (!blankPeriod && !swapped) {
        expect(result.ok, JSON.stringify(one)).toBe(direct.ok);
      } else {
        expect(result.ok, JSON.stringify(one)).toBe(false);
      }
    }
    expect(accepted).toBeGreaterThan(50);
  });

  test("the shifts follow their first day, with Monday first", () => {
    const day = (weekday: Weekday, ...periods: [string, string][]) => ({
      weekday,
      periods: periods.map(([start, end]) => ({ start, end })),
    });
    const saturday: [string, string] = ["09:00", "14:00"];
    expect(
      shiftsFromHours([
        day(0, saturday),
        day(1),
        day(2, ["09:00", "12:00"], ["13:00", "18:00"]),
        day(3, saturday),
        day(4, ["09:00", "12:00"], ["13:00", "18:00"]),
        day(5, ["09:00", "18:00"]),
        day(6, saturday),
      ]),
    ).toEqual([
      shift([2, 4], "09:00", "18:00", ["12:00", "13:00"]),
      shift([3, 6, 0], "09:00", "14:00"),
      shift([5], "09:00", "18:00"),
    ]);
  });
});

describe("R52: each error is said once, in its shift and field", () => {
  const week = [1, 2, 3, 4, 5];
  const right = shift([6], "09:00", "14:00");
  const cases: [string, Shift, [string, string][]][] = [
    ["times without any day", shift([], "09:00", "18:00"), [["days", "no_days"]]],
    [
      "days without times, never a day off",
      shift(week),
      [
        ["start", "incomplete"],
        ["end", "incomplete"],
      ],
    ],
    ["days without the start", shift(week, "", "18:00"), [["start", "incomplete"]]],
    ["days without the end", shift(week, "09:00"), [["end", "incomplete"]]],
    [
      "days and a break without the start and the end",
      shift(week, "", "", ["12:00", "13:00"]),
      [
        ["start", "incomplete"],
        ["end", "incomplete"],
      ],
    ],
    ["a day of another shift", shift([5, 6], "09:00", "18:00"), [["days", "repeated_day"]]],
    ["09:10", shift(week, "09:10", "18:00"), [["start", "invalid_time"]]],
    ["24:00", shift(week, "09:00", "24:00"), [["end", "invalid_time"]]],
    ["end before start", shift(week, "18:00", "09:00"), [["end", "end_not_after_start"]]],
    ["end equal to start", shift(week, "09:00", "09:00"), [["end", "end_not_after_start"]]],
    [
      "end before start, with a break",
      shift(week, "18:00", "09:00", ["12:00", "13:00"]),
      [["end", "end_not_after_start"]],
    ],
    [
      "a break without the start",
      shift(week, "09:00", "18:00", ["", "13:00"]),
      [["breakStart", "incomplete"]],
    ],
    [
      "a break without the end",
      shift(week, "09:00", "18:00", ["12:00", ""]),
      [["breakEnd", "incomplete"]],
    ],
    [
      "a blank break",
      shift(week, "09:00", "18:00", ["", ""]),
      [
        ["breakStart", "incomplete"],
        ["breakEnd", "incomplete"],
      ],
    ],
    [
      "a break in minutes that are not quarters",
      shift(week, "09:00", "18:00", ["12:05", "13:00"]),
      [["breakStart", "invalid_time"]],
    ],
    [
      "an inverted break",
      shift(week, "09:00", "18:00", ["13:00", "12:00"]),
      [["breakEnd", "break_inverted"]],
    ],
    ...(
      [
        ["08:00", "10:00", "breakStart"],
        ["09:00", "10:00", "breakStart"],
        ["18:00", "19:00", "breakStart"],
        ["12:00", "18:00", "breakEnd"],
        ["12:00", "19:00", "breakEnd"],
      ] as const
    ).map(([from, to, field]): [string, Shift, [string, string][]] => [
      `a break outside the shift, ${from} to ${to}`,
      shift(week, "09:00", "18:00", [from, to]),
      [[field, "break_outside"]],
    ]),
  ];

  test.each(cases)("R52: %s", (_name, wrong, expected) => {
    expect(hoursFromShifts([right, wrong])).toEqual({
      ok: false,
      errors: expected.map(([field, code]) => ({ shift: 1, field, code })),
    });
  });

  test("a blank shift is ignored, but keeps its number", () => {
    const blank = shift([]);
    expect(hoursFromShifts([blank, right, shift([], "", "", ["", ""])]).ok).toBe(true);
    expect(hoursFromShifts([blank, shift([1])])).toMatchObject({ errors: [{ shift: 1 }, {}] });
  });

  test("no shift at all is a barber without working days", () => {
    const result = hoursFromShifts([shift([])]);
    expect(result.ok && parseSchedule(result.hours)).toEqual({ ok: true, rows: [] });
    expect(result.ok && result.hours).toHaveLength(7);
  });

  const malformed: [string, unknown][] = [
    ["nothing", undefined],
    ["null", null],
    ["an empty list", []],
    ["eight shifts", Array.from({ length: 8 }, () => shift([]))],
    ["no days", [{ ...right, days: null }]],
    ["an invalid day", [shift([7], "09:00", "18:00")]],
    ["the same day twice in one shift", [shift([1, 1], "09:00", "18:00")]],
    ["no start", [{ ...right, start: null }]],
    ["no end", [{ ...right, end: undefined }]],
    ["no answer about the break", [{ ...right, break: undefined }]],
    ["a break without the end field", [{ ...right, break: { start: "12:00" } }]],
  ];
  test.each(malformed)("R52: %s is invalid data, never a day off", (_name, input) => {
    expect(hoursFromShifts(input)).toEqual({
      ok: false,
      errors: [{ shift: null, field: null, code: "malformed" }],
    });
  });
});
