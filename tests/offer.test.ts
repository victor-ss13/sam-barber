import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import {
  findFreeTimes,
  findOfferedService,
  listOfferedBarbers,
  listOfferedServices,
} from "@/server/booking/offer";
import { createService, setServiceActive } from "@/server/catalog/services";
import { getDb, getPool } from "@/server/db/client";
import { createBarber, setBarberActive } from "@/server/staff/barbers";
import { createUser } from "./helpers";

const db = getDb();
const sql = (text: string, values: unknown[] = []) => getPool().query(text, values);

const now = new Date("2027-01-04T15:00:00Z"); // Monday, 12:00 in São Paulo
const missing = "6f9619ff-8b86-d011-b42d-00c04fc964ff";

type Periods = [string, string][];

async function newService(name = "Corte", duration = "60") {
  const result = await createService(db, { name, duration, price: "50" });
  if (result.status !== "created") throw new Error(result.status);
  return result.service.id;
}

async function newBarber(name: string, days: Record<number, Periods>) {
  const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    periods: (days[weekday] ?? []).map(([start, end]) => ({ start, end })),
  }));
  const result = await createBarber(db, { name, hours });
  if (result.status !== "created") throw new Error(result.status);
  return result.id;
}

const tuesday = { 2: [["09:00", "12:00"]] as Periods };

async function found(serviceId: string, barberId: string) {
  const result = await findFreeTimes(db, { serviceId, barberId, now });
  if (result.status !== "found") throw new Error(result.status);
  return result;
}

const datesWithTimes = (days: { date: string; times: string[] }[]) =>
  days.filter((day) => day.times.length).map((day) => day.date);

async function wipe() {
  await sql("delete from working_hours");
  await sql("delete from barber");
  await sql("delete from service");
}
beforeEach(wipe);
afterAll(async () => {
  await wipe();
  await getPool().end();
});

describe("R61: only what is active is offered", () => {
  test("R61: a deactivated service is out of the list and cannot be reached by its id", async () => {
    const barberId = await newBarber("Caio", tuesday);
    const cut = await newService("Corte");
    const beard = await newService("Barba");
    await setServiceActive(db, beard, false);

    expect(await listOfferedServices(db)).toEqual([
      { id: cut, name: "Corte", durationMinutes: 60, priceCents: 5000 },
    ]);
    expect(await findOfferedService(db, cut)).not.toBeNull();
    expect(await findOfferedService(db, beard)).toBeNull();
    expect(await findFreeTimes(db, { serviceId: beard, barberId, now })).toEqual({
      status: "service_unavailable",
    });
  });

  test("R61: neither a deactivated barber nor one without working hours is offered", async () => {
    const serviceId = await newService();
    const caio = await newBarber("Caio", tuesday);
    const off = await newBarber("Renato", tuesday);
    const idle = await newBarber("Téo", {});
    await setBarberActive(db, off, false);

    expect((await listOfferedBarbers(db)).map((item) => item.id)).toEqual([caio]);
    for (const barberId of [off, idle]) {
      expect(await findFreeTimes(db, { serviceId, barberId, now })).toEqual({
        status: "barber_unavailable",
      });
    }
  });

  test("R61: malformed and unknown ids are an expected result", async () => {
    const serviceId = await newService();
    const barberId = await newBarber("Caio", tuesday);
    for (const id of [missing, "", "abc", "' or 1=1 --"]) {
      expect(await findOfferedService(db, id), id).toBeNull();
      expect((await findFreeTimes(db, { serviceId: id, barberId, now })).status, id).toBe(
        "service_unavailable",
      );
      expect((await findFreeTimes(db, { serviceId, barberId: id, now })).status, id).toBe(
        "barber_unavailable",
      );
    }
  });

  test("R61: with nothing registered, the lists are empty", async () => {
    expect(await listOfferedServices(db)).toEqual([]);
    expect(await listOfferedBarbers(db)).toEqual([]);
  });

  test("R61: the public barber is only id, name and days, even with access", async () => {
    const serviceId = await newService();
    const { id: userId, email, barberId } = await createUser("barber");
    await sql(
      `insert into working_hours (barber_id, weekday, position, starts_at, ends_at)
       values ($1::uuid, 2, 1, '09:00', '12:00'), ($1::uuid, 2, 2, '13:00', '18:00'),
              ($1::uuid, 4, 1, '09:00', '12:00')`,
      [barberId],
    );

    const list = await listOfferedBarbers(db);
    const result = await found(serviceId, barberId);
    const expected = { id: barberId, name: expect.any(String), days: [2, 4] };
    expect(list).toStrictEqual([expected]);
    expect(result.barber).toStrictEqual(expected);
    expect(Object.keys(result).sort()).toEqual(["barber", "days", "service", "status"]);

    const sent = JSON.stringify([list, result]);
    expect(sent).not.toContain(email);
    expect(sent).not.toContain(userId);
  });
});

test("R61: the lists are alphabetical, with accents in their place", async () => {
  for (const name of ["Sobrancelha", "Ação", "barba"]) await newService(name);
  for (const name of ["Téo", "Átila", "Caio"]) await newBarber(name, tuesday);
  expect((await listOfferedServices(db)).map((item) => item.name)).toEqual([
    "Ação",
    "barba",
    "Sobrancelha",
  ]);
  expect((await listOfferedBarbers(db)).map((item) => item.name)).toEqual(["Átila", "Caio", "Téo"]);
});

test("R23: every barber is offered for every service", async () => {
  const services = [await newService("Corte"), await newService("Barba", "30")];
  const barbers = [await newBarber("Caio", tuesday), await newBarber("Téo", tuesday)];
  for (const serviceId of services) {
    for (const barberId of barbers) {
      expect(datesWithTimes((await found(serviceId, barberId)).days)).not.toEqual([]);
    }
  }
});

test("R24 and R60: the times come from the hours of that barber and the duration", async () => {
  const serviceId = await newService("Corte", "60");
  const caio = await newBarber("Caio", {
    2: [
      ["09:00", "10:30"],
      ["13:00", "14:00"],
    ],
  });
  await newBarber("Téo", { 2: [["18:00", "20:00"]] });

  const { days } = await found(serviceId, caio);
  expect(days.find((day) => day.date === "2027-01-05")?.times).toEqual([
    "09:00",
    "09:15",
    "09:30",
    "13:00",
  ]);
});

test("R59: every date from today to today plus 30 comes back, also the empty ones", async () => {
  const { days } = await found(await newService(), await newBarber("Caio", tuesday));
  expect(days).toHaveLength(31);
  expect([days[0].date, days.at(-1)?.date]).toEqual(["2027-01-04", "2027-02-03"]);
  expect(datesWithTimes(days)).toEqual([
    "2027-01-05",
    "2027-01-12",
    "2027-01-19",
    "2027-01-26",
    "2027-02-02",
  ]);
});

test("R24: a service longer than any period leaves every day without a time", async () => {
  const { days } = await found(await newService("Longo", "240"), await newBarber("Caio", tuesday));
  expect(datesWithTimes(days)).toEqual([]);
});

test("R29: hours of Sunday appear on Sunday, and hours of Saturday on Saturday", async () => {
  const serviceId = await newService();
  const sunday = await newBarber("Domingos", { 0: [["09:00", "12:00"]] });
  const saturday = await newBarber("Sábato", { 6: [["09:00", "12:00"]] });
  expect(datesWithTimes((await found(serviceId, sunday)).days)).toEqual([
    "2027-01-10",
    "2027-01-17",
    "2027-01-24",
    "2027-01-31",
  ]);
  expect(datesWithTimes((await found(serviceId, saturday)).days)).toEqual([
    "2027-01-09",
    "2027-01-16",
    "2027-01-23",
    "2027-01-30",
  ]);
});

test("the working hours are read once, not once a day", async () => {
  const serviceId = await newService();
  const barberId = await newBarber("Caio", tuesday);
  const query = vi.spyOn(getPool(), "query");
  try {
    await found(serviceId, barberId);
    // the service; the barber with the hours; what is taken; the time off (R90)
    expect(query).toHaveBeenCalledTimes(4);
  } finally {
    query.mockRestore();
  }
});
