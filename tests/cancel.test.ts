import { inspect } from "node:util";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { onRequestError } from "@/instrumentation";
import { cancelWindow, findAppointment } from "@/server/booking/appointment";
import { book } from "@/server/booking/book";
import { cancelByCustomer } from "@/server/booking/cancel";
import { hashLinkCode, newLinkCode } from "@/server/booking/link-code";
import { findFreeTimes } from "@/server/booking/offer";
import { getPool } from "@/server/db/client";
import { setBarberActive } from "@/server/staff/barbers";
import {
  counts,
  db,
  newBarber,
  newService,
  now,
  phone,
  racePool,
  request,
  sql,
  wipe,
  wipeAppointments,
} from "./booking-helpers";

let serviceId = "";
let barberId = "";
beforeEach(async () => {
  await wipe();
  serviceId = await newService();
  barberId = await newBarber("Caio", [["00:00", "23:45"]]);
});
afterAll(async () => {
  await wipe();
  await getPool().end();
});

type Overrides = Partial<Parameters<typeof request>[0]>;
const ask = (overrides: Overrides = {}) => request({ serviceId, barberId, ...overrides });
async function booked(overrides: Overrides = {}) {
  const input = ask(overrides);
  const result = await book(db, input, now);
  if (result.status !== "booked") throw new Error(result.status);
  return input;
}
const statusOf = async (code: string, at = now) => (await cancelByCustomer(db, code, at)).status;
const rowOf = async (code: string) =>
  (await sql("select * from appointment where cancel_token_hash = $1", [hashLinkCode(code)]))
    .rows[0];

// The appointment is on 2027-01-05 at 10:00 in São Paulo, 13:00 UTC
const inTime = new Date("2027-01-05T11:00:00Z");
const oneSecondLate = new Date("2027-01-05T11:00:01Z");

test("R6: cancels with exactly 2 hours, records who did it, and changes nothing else", async () => {
  const { code } = await booked({ customer: { email: "pessoa@example.com" } });
  const before = await rowOf(code);
  const result = await cancelByCustomer(db, code, inTime);
  expect(result).toMatchObject({
    status: "canceled",
    appointment: { status: "canceled_by_customer", serviceName: "Corte", time: "10:00" },
  });
  // Compared as a boolean: a failure would print the name and the phone
  const after = await rowOf(code);
  const kept = Object.keys(before).filter((key) => key !== "status");
  expect(kept.every((key) => inspect(before[key]) === inspect(after[key]))).toBe(true);
  const events = await sql(
    "select from_status, to_status, actor, user_id from appointment_event order by created_at",
  );
  expect(events.rows).toEqual([
    { from_status: null, to_status: "scheduled", actor: "customer", user_id: null },
    {
      from_status: "scheduled",
      to_status: "canceled_by_customer",
      actor: "customer",
      user_id: null,
    },
  ]);
});

test("R6: refuses 1 second later, and after the start", async () => {
  const { code } = await booked();
  for (const at of [oneSecondLate, new Date("2027-01-05T13:00:00Z"), new Date("2027-01-06")]) {
    expect(await statusOf(code, at), at.toISOString()).toBe("too_late");
  }
  expect((await rowOf(code)).status).toBe("scheduled");
  expect((await counts()).events).toBe(1);
});

test("R69: the page was opened in time, and the request arrived later", async () => {
  const { code } = await booked();
  const page = await findAppointment(db, code);
  expect(cancelWindow(page!, inTime)?.open).toBe(true);
  expect(await statusOf(code, oneSecondLate)).toBe("too_late");
});

test("R6: 20 simultaneous requests cancel once, and all read that it is canceled", async () => {
  const race = await racePool(20);
  try {
    for (let round = 0; round < 5; round++) {
      await wipeAppointments();
      const { code } = await booked();
      const results = await Promise.all(
        Array.from({ length: 20 }, () => cancelByCustomer(race.db, code, now)),
      );
      expect(results[0].status).toBe("canceled");
      for (const result of results) expect(result).toEqual(results[0]);
      expect(await counts()).toEqual({ appointments: 1, events: 2, notices: 1 });
    }
  } finally {
    await race.end();
  }
});

test("section 4: the other states do not change and get no event", async () => {
  const { code } = await booked();
  for (const [status, answer] of [
    ["completed", "closed"],
    ["no_show", "closed"],
    ["canceled_by_shop", "canceled"],
    ["canceled_by_customer", "canceled"],
  ]) {
    await sql("update appointment set status = $1", [status]);
    // also after the deadline: the state comes first
    for (const at of [now, oneSecondLate]) expect(await statusOf(code, at), status).toBe(answer);
    expect((await rowOf(code)).status).toBe(status);
    expect((await counts()).events).toBe(1);
  }
});

describe("R5: the canceled time is free again", () => {
  test("R5: it goes back to the list, and another person books it", async () => {
    const { code } = await booked();
    const offered = async () => {
      const result = await findFreeTimes(db, { serviceId, barberId, now });
      if (result.status !== "found") throw new Error(result.status);
      return result.days.find((day) => day.date === "2027-01-05")!.times.includes("10:00");
    };
    expect(await offered()).toBe(false);
    await cancelByCustomer(db, code, now);
    expect(await offered()).toBe(true);
    await booked({ customer: { phone: phone(1) } });
  });

  test("R5: canceling and booking at the same instant never overlap, 20 rounds", async () => {
    const race = await racePool(6);
    try {
      for (let round = 0; round < 20; round++) {
        await wipeAppointments();
        const { code } = await booked();
        const cancel = () => cancelByCustomer(race.db, code, now);
        const others = ["10:00", "10:15", "09:15", "10:00"].map(
          (time, n) => () => book(race.db, ask({ time, customer: { phone: phone(n + 1) } }), now),
        );
        const [first, ...bookings] = await Promise.all(
          round % 2
            ? [cancel(), ...others.map((run) => run())]
            : [...others.map((run) => run()), cancel()].reverse(),
        );
        expect(first.status).toBe("canceled");
        const taken = bookings.filter((result) => result.status !== "booked");
        expect(taken.every((result) => result.status === "time_taken")).toBe(true);
        const { rows } = await sql(
          `select count(*)::int as pairs from appointment a join appointment b
             on a.id < b.id and a.barber_id = b.barber_id
             and a.starts_at < b.ends_at and b.starts_at < a.ends_at
           where a.status = 'scheduled' and b.status = 'scheduled'`,
        );
        expect(rows[0].pairs).toBe(0);
      }
    } finally {
      await race.end();
    }
  });

  test("R5: the time is taken until the cancellation commits", async () => {
    await booked();
    const other = await getPool().connect();
    try {
      await other.query("begin");
      await other.query("update appointment set status = 'canceled_by_customer'");
      const again = () => book(db, ask({ customer: { phone: phone(1) } }), now);
      expect((await again()).status).toBe("time_taken");
      await other.query("commit");
      expect((await again()).status).toBe("booked");
    } finally {
      other.release();
    }
  });
});

test("R28 and R65: canceling opens a place in the limit of 2", async () => {
  const { code } = await booked({ time: "09:00" });
  await booked({ time: "10:00" });
  const third = async () => (await book(db, ask({ time: "14:00" }), now)).status;
  expect(await third()).toBe("too_many");
  await cancelByCustomer(db, code, now);
  expect(await third()).toBe("booked");
});

test("R27: after the cancellation, the barber can be deactivated", async () => {
  const { code } = await booked();
  expect((await setBarberActive(db, barberId, false, now)).status).toBe("has_appointments");
  await cancelByCustomer(db, code, now);
  expect((await setBarberActive(db, barberId, false, now)).status).toBe("updated");
});

test("R70: canceling records no notice", async () => {
  const { code } = await booked({ customer: { email: "pessoa@example.com" } });
  await cancelByCustomer(db, code, now);
  await cancelByCustomer(db, code, now);
  const { rows } = await sql("select kind from notification");
  expect(rows).toEqual([{ kind: "booked" }, { kind: "booked" }]);
});

test("one code never changes another appointment, and bad codes have one answer", async () => {
  const mine = await booked({ time: "09:00" });
  const other = await booked({ time: "14:00", customer: { phone: phone(1) } });
  const before = inspect(await rowOf(other.code));
  for (const code of [newLinkCode(), "", "abc", hashLinkCode(other.code), `${other.code} `]) {
    expect((await cancelByCustomer(db, code, now)).status).toBe("not_found");
  }
  expect((await counts()).events).toBe(2);
  await cancelByCustomer(db, mine.code, now);
  expect(inspect(await rowOf(other.code)) === before).toBe(true);
});

describe.each(["UTC", "Asia/Tokyo"])("R29: process in %s", (zone) => {
  const original = process.env.TZ;
  beforeEach(() => {
    process.env.TZ = zone;
  });
  afterEach(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });

  test("R21 and R29: the deadline of 01:00 is 23:00 of the day before", async () => {
    expect(new Date().getTimezoneOffset()).toBe(zone === "UTC" ? 0 : -540);
    const { code } = await booked({ time: "01:00" });
    const page = (await findAppointment(db, code))!;
    const until = { date: "2027-01-04", time: "23:00" };
    // 02:00 UTC is 23:00 in São Paulo
    expect(cancelWindow(page, new Date("2027-01-05T02:00:00Z"))).toEqual({
      open: true,
      until,
      today: "2027-01-04",
    });
    expect(cancelWindow(page, new Date("2027-01-05T03:00:00Z"))).toEqual({
      open: false,
      until,
      today: "2027-01-05",
    });
    expect(await statusOf(code, new Date("2027-01-05T02:00:01Z"))).toBe("too_late");
    expect(await statusOf(code, new Date("2027-01-05T02:00:00Z"))).toBe("canceled");
    expect(cancelWindow((await findAppointment(db, code))!, now)).toBeNull();
  });
});

test("a failure in the event undoes the change, and leaks nothing to the log", async () => {
  const input = await booked({
    customer: {
      firstName: "Zuleica",
      lastName: "Quaresma",
      phone: "(11) 90000-7391",
      email: "zuleica.q@example.com",
    },
  });
  const output: string[] = [];
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation((...parts) => {
      output.push(parts.map((part) => inspect(part, { depth: 10 })).join(" "));
    }),
  );
  await sql(
    `alter table appointment_event add constraint test_refusal
       check (to_status <> 'canceled_by_customer') not valid`,
  );
  try {
    const error = await cancelByCustomer(db, input.code, now).then(
      (result) => new Error(`unexpected ${result.status}`),
      (reason: Error) => reason,
    );
    expect(error.message).toMatch(/^Database failure: \w+ 23514$/);
    output.push(inspect(error, { depth: 10, showHidden: true }));
    await onRequestError(
      error,
      { path: `/agendamento/${input.code}`, method: "POST", headers: {} },
      {
        routerKind: "App Router",
        routePath: "/agendamento/[codigo]",
        routeType: "action",
      } as never,
    );
  } finally {
    await sql("alter table appointment_event drop constraint test_refusal");
  }
  expect((await rowOf(input.code)).status).toBe("scheduled");
  expect((await counts()).events).toBe(1);
  // The normal answers too: canceled, repeated, unknown
  for (const code of [input.code, input.code, newLinkCode()]) await cancelByCustomer(db, code, now);
  for (const spy of spies) spy.mockRestore();
  const personal = ["Zuleica", "Quaresma", "7391", "zuleica", input.code, hashLinkCode(input.code)];
  expect(output.some((line) => line.includes("23514"))).toBe(true);
  expect(personal.some((part) => output.join("\n").includes(part))).toBe(false);
});
