import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { loadStep, readChoice } from "@/app/(default)/agendar/load-step";
import { groupTimes, openWeek } from "@/app/(default)/agendar/week";
import { pt } from "@/i18n/pt";
import { createService, setServiceActive } from "@/server/catalog/services";
import { formatShortPrice } from "@/server/catalog/money";
import { getDb, getPool } from "@/server/db/client";
import { addDays } from "@/server/booking/calendar";
import { createBarber, setBarberActive } from "@/server/staff/barbers";

const db = getDb();
async function wipe() {
  for (const table of ["working_hours", "barber", "service"]) {
    await getPool().query(`delete from ${table}`);
  }
}
beforeEach(wipe);
afterAll(async () => {
  await wipe();
  await getPool().end();
});

async function offer() {
  const service = await createService(db, { name: "Corte", duration: "30", price: "50" });
  const barber = await createBarber(db, {
    name: "Caio",
    hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      periods: [{ start: "09:00", end: "18:00" }],
    })),
  });
  if (service.status !== "created" || barber.status !== "created") throw new Error("not created");
  return { serviceId: service.service.id, barberId: barber.id };
}

describe("the step comes from the choices in the URL", () => {
  test("no choice, a service, a service and a barber", async () => {
    const { serviceId, barberId } = await offer();
    expect(await loadStep()).toMatchObject({ step: 1, unavailable: false });
    expect(await loadStep({ serviceId })).toMatchObject({ step: 2, unavailable: false });
    expect(await loadStep({ serviceId, barberId })).toMatchObject({ step: 3 });
    // a barber alone does not skip the service
    expect(await loadStep({ serviceId: undefined, barberId })).toMatchObject({
      step: 1,
      unavailable: false,
    });
  });

  test("R61: a choice that is not valid goes back to its step, and says so", async () => {
    const { serviceId, barberId } = await offer();
    const repeated = readChoice([serviceId, serviceId]);
    expect(repeated).toBe("");
    for (const bad of ["", "abc", "6f9619ff-8b86-d011-b42d-00c04fc964ff"]) {
      expect(await loadStep({ serviceId: bad }), bad).toMatchObject({ step: 1, unavailable: true });
      expect(await loadStep({ serviceId: bad, barberId }), bad).toMatchObject({
        step: 1,
        unavailable: true,
      });
      expect(await loadStep({ serviceId, barberId: bad }), bad).toMatchObject({
        step: 2,
        unavailable: true,
      });
    }

    await setBarberActive(db, barberId, false);
    expect(await loadStep({ serviceId, barberId })).toMatchObject({ step: 2, unavailable: true });
    await setServiceActive(db, serviceId, false);
    expect(await loadStep({ serviceId, barberId })).toMatchObject({ step: 1, unavailable: true });
  });
});

describe("the week of step 3", () => {
  // 31 days from Monday, 2027-01-04, with times only on the given positions
  const days = (...free: number[]) =>
    Array.from({ length: 31 }, (_, index) => ({
      date: addDays("2027-01-04", index),
      times: free.includes(index) ? ["09:00"] : [],
    }));

  test("opens on the first day with a free time, even if it is in another week", () => {
    expect(openWeek(days(1, 8), undefined)).toMatchObject({
      selected: { date: "2027-01-05" },
      problem: null,
      previous: null,
      next: "2027-01-12",
    });
    expect(openWeek(days(9), undefined)).toMatchObject({
      selected: { date: "2027-01-13" },
      previous: "2027-01-04",
    });
  });

  test("R59: a day that is malformed, repeated or out of range shows the first free day", () => {
    for (const asked of ["", "abc", "2027-01-03", "2027-02-04", "2027-02-30"]) {
      expect(openWeek(days(1), asked), asked).toMatchObject({
        selected: { date: "2027-01-05" },
        problem: "invalid_day",
      });
    }
  });

  test("a day without a time stays in its week, with nothing selected", () => {
    const week = openWeek(days(1, 8), "2027-01-13");
    expect(week).toMatchObject({ selected: null, problem: "no_times", next: "2027-01-18" });
    expect(week?.days[0].date).toBe("2027-01-11");
  });

  test("R59: the weeks end at today plus 30", () => {
    const week = openWeek(days(1, 29), "2027-02-02");
    expect(week?.days.map((day) => day.date)).toEqual(["2027-02-01", "2027-02-02", "2027-02-03"]);
    expect(week?.next).toBeNull();
  });

  test("no free time in the whole period", () => {
    expect(openWeek(days(), undefined)).toBeNull();
    expect(openWeek(days(), "2027-01-05")).toBeNull();
  });

  test("morning ends before 12:00 and afternoon before 18:00; empty parts are left out", () => {
    expect(groupTimes(["11:45", "12:00", "17:45", "18:00"])).toEqual([
      { part: "morning", times: ["11:45"] },
      { part: "afternoon", times: ["12:00", "17:45"] },
      { part: "evening", times: ["18:00"] },
    ]);
    expect(groupTimes(["09:00"])).toHaveLength(1);
  });
});

test("the words for days, months and prices", () => {
  const { workingDays, months, longDate } = pt.booking;
  expect(workingDays([2, 3, 4, 5, 6])).toBe("Terça a sábado");
  expect(workingDays([0, 6])).toBe("Sábado e domingo");
  expect(workingDays([1, 3, 5])).toBe("Segunda, quarta e sexta");
  expect(workingDays([0, 5, 6])).toBe("Sexta a domingo");
  expect(workingDays([0])).toBe("Domingo");
  expect(workingDays([0, 1, 2, 3, 4, 5, 6])).toBe("Todos os dias");
  expect(longDate(2, "2027-01-05")).toBe("Terça, 5 de janeiro");
  expect(months("2027-01-04", "2027-01-10")).toBe("Janeiro de 2027");
  expect(months("2027-01-28", "2027-02-03")).toBe("Janeiro e fevereiro de 2027");
  expect(months("2026-12-28", "2027-01-03")).toBe("Dezembro de 2026 e janeiro de 2027");
  expect([5000, 5050, 125000].map(formatShortPrice)).toEqual([
    "R$\u00a050",
    "R$\u00a050,50",
    "R$\u00a01.250",
  ]);
});
