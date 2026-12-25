import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  addDays,
  bookableDates,
  isBookableDate,
  wallClock,
  weekdayOf,
} from "@/server/booking/calendar";
import { freeTimes, type DayRequest } from "@/server/booking/free-times";

const originalZone = process.env.TZ;
afterAll(() => {
  if (originalZone === undefined) delete process.env.TZ;
  else process.env.TZ = originalZone;
});

// 2027-01-05 is a Tuesday. São Paulo is 3 hours behind UTC on that date
const dayBefore = new Date("2027-01-04T15:00:00Z");
const morning = [{ start: "09:00", end: "12:00" }];
const day = (overrides: Partial<DayRequest> = {}) =>
  freeTimes({
    periods: morning,
    busy: [],
    durationMinutes: 60,
    date: "2027-01-05",
    now: dayBefore,
    ...overrides,
  });

// R29: every rule below gives the same answer whatever the zone of the process
describe.each([
  ["UTC", 0],
  ["Asia/Tokyo", -540],
  ["America/Sao_Paulo", 180],
])("process in %s", (zone, offset) => {
  beforeAll(() => {
    process.env.TZ = zone;
  });

  test("the process really is in this zone", () => {
    expect(dayBefore.getTimezoneOffset()).toBe(offset);
  });

  test("R24: 09:00 to 12:00 with 60 minutes goes from 09:00 to 11:00, every 15 minutes", () => {
    expect(day()).toEqual([
      "09:00",
      "09:15",
      "09:30",
      "09:45",
      "10:00",
      "10:15",
      "10:30",
      "10:45",
      "11:00",
    ]);
  });

  test("R24: a service as long as the period has one time; a longer one has none", () => {
    expect(day({ durationMinutes: 180 })).toEqual(["09:00"]);
    expect(day({ durationMinutes: 195 })).toEqual([]);
    expect(day({ periods: [] })).toEqual([]);
  });

  test("R24: the limits of the clock, from 00:00 to 23:45", () => {
    const times = day({ periods: [{ start: "00:00", end: "23:45" }], durationMinutes: 15 });
    expect(times).toHaveLength(95);
    expect([times[0], times.at(-1)]).toEqual(["00:00", "23:30"]);
  });

  test("R60: no service crosses the break", () => {
    const periods = [
      { start: "13:00", end: "15:00" },
      { start: "10:00", end: "12:00" },
    ];
    expect(day({ periods, durationMinutes: 90 })).toEqual([
      "10:00",
      "10:15",
      "10:30",
      "13:00",
      "13:15",
      "13:30",
    ]);
    expect(day({ periods, durationMinutes: 150 })).toEqual([]);
  });

  test("R60: touching periods are one", () => {
    const periods = [
      { start: "11:00", end: "12:00" },
      { start: "12:00", end: "13:00" },
    ];
    expect(day({ periods })).toEqual(["11:00", "11:15", "11:30", "11:45", "12:00"]);
    expect(day({ periods, durationMinutes: 120 })).toEqual(["11:00"]);
    // the periods received are not changed
    expect(periods[0].end).toBe("12:00");
  });

  test("R58: a time equal to the current minute is out", () => {
    const at = (now: string) => day({ durationMinutes: 15, now: new Date(now) })[0];
    expect(at("2027-01-05T13:14:00Z")).toBe("10:15");
    expect(at("2027-01-05T13:14:59Z")).toBe("10:15");
    expect(at("2027-01-05T13:15:00Z")).toBe("10:30");
    expect(at("2027-01-05T13:15:59Z")).toBe("10:30");
  });

  test("R58: after the working hours, today has no time and tomorrow does", () => {
    const now = new Date("2027-01-05T21:00:00Z");
    expect(day({ now })).toEqual([]);
    expect(day({ now, date: "2027-01-06" })).toHaveLength(9);
  });

  test("R59: from today to today plus 30, both included", () => {
    const now = new Date("2027-01-05T13:00:00Z");
    expect(bookableDates(now)).toHaveLength(31);
    expect(isBookableDate("2027-01-04", now)).toBe(false);
    expect(isBookableDate("2027-01-05", now)).toBe(true);
    expect(isBookableDate("2027-02-04", now)).toBe(true); // over the end of the month
    expect(isBookableDate("2027-02-05", now)).toBe(false);

    expect(day({ now, date: "2027-01-04" })).toEqual([]);
    expect(day({ now, date: "2027-02-04" })).toHaveLength(9);
    expect(day({ now, date: "2027-02-05" })).toEqual([]);
  });

  test("R59: over the end of the year and a 29 February", () => {
    const december = bookableDates(new Date("2026-12-25T15:00:00Z"));
    expect(december.slice(6, 8)).toEqual(["2026-12-31", "2027-01-01"]);
    expect(december.at(-1)).toBe("2027-01-24");

    const leap = bookableDates(new Date("2028-02-10T15:00:00Z"));
    expect(leap).toContain("2028-02-29");
    expect(leap.at(-1)).toBe("2028-03-11");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
  });

  test("R59: malformed text and days that do not exist are refused, without an exception", () => {
    const now = new Date("2027-02-10T13:00:00Z");
    for (const date of ["", "abc", "2027-02-30", "2027-2-15", "2027-02-15x", "15/02/2027"]) {
      expect(isBookableDate(date, now), date).toBe(false);
      expect(day({ now, date }), date).toEqual([]);
    }
  });

  test("R29: at 23:30 in São Paulo, UTC is already tomorrow and today is still today", () => {
    const now = new Date("2027-01-06T02:30:00Z");
    expect(wallClock(now)).toEqual({ date: "2027-01-05", time: "23:30" });
    expect(bookableDates(now)[0]).toBe("2027-01-05");
    expect(bookableDates(now).at(-1)).toBe("2027-02-04");
    const periods = [{ start: "23:00", end: "23:45" }];
    // 23:30 has started, and today is not treated as a past or a future day
    expect(day({ periods, durationMinutes: 15, now })).toEqual([]);
    expect(day({ periods, durationMinutes: 15, now, date: "2027-01-06" })).toHaveLength(3);
  });

  test("R29: midnight in São Paulo is 00:00, never 24:00", () => {
    expect(wallClock(new Date("2027-01-05T03:00:00Z"))).toEqual({
      date: "2027-01-05",
      time: "00:00",
    });
  });

  test("R29: the offset comes from the zone (in December 2018, summer time, it was 2 hours)", () => {
    expect(wallClock(new Date("2018-12-01T12:15:00Z")).time).toBe("10:15");
  });

  test("R29: the weekday belongs to the date, not to the process", () => {
    expect(weekdayOf("2027-01-03")).toBe(0);
    expect(weekdayOf("2027-01-09")).toBe(6);
  });
});
