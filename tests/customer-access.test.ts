// The entrance of the customer with a code by phone (R36 to R40, R45, R66, R93 to R96)
import { createHash, randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { Viewer } from "@/server/auth/viewer";
import { book } from "@/server/booking/book";
import { cancelByCustomer } from "@/server/booking/cancel";
import { cancelByShop, completeAppointment } from "@/server/booking/change-status";
import { newLinkCode } from "@/server/booking/link-code";
import { bookByStaff } from "@/server/booking/staff-booking";
import { endAccess, findAccess } from "@/server/customer/access";
import {
  cancelWithAccess,
  findCustomerAppointment,
  listCustomerAppointments,
} from "@/server/customer/appointments";
import { requestCode, verifyCode } from "@/server/customer/codes";
import { getPool } from "@/server/db/client";
import { db, newBarber, newService, now, racePool, request, sql, wipe } from "./booking-helpers";
import { createUser } from "./helpers";

// R105: codes are only asked for with the demo on
process.env.DEMO_MODE = "on";

const secret = "test-only-secret-with-more-than-32-characters";
const mine = "11900001111";
const theirs = "11900002222";
const after = (seconds: number, from = now) => new Date(from.getTime() + seconds * 1000);

let serviceId = "";
let caio = "";
let admin: Viewer;
beforeEach(async () => {
  await wipe();
  serviceId = await newService();
  caio = await newBarber();
  admin = { role: "admin", userId: (await createUser("admin")).id };
});
afterAll(async () => {
  await wipe();
  await getPool().end();
});

const ask = (at = now, phone: unknown = mine) => requestCode(db, secret, phone, at);
async function sent(at = now, phone = mine) {
  const result = await ask(at, phone);
  if (result.status !== "sent") throw new Error(result.status);
  return result.code;
}
const check = (code: unknown, at = now, phone: unknown = mine) =>
  verifyCode(db, secret, { phone, code }, at);
const wrongFor = (code: string) => (code === "000000" ? "000001" : "000000");
async function enter(phone = mine, at = now) {
  const result = await check(await sent(at, phone), at, phone);
  if (result.status !== "entered") throw new Error(result.status);
  return result.token;
}
const rows = async (table: "verification_code" | "customer_access") =>
  (await sql(`select * from ${table} order by created_at`)).rows;

async function booked(time: string, phone = mine, date = "2027-01-05") {
  const input = request({ serviceId, barberId: caio, date, time, customer: { phone } });
  const result = await book(db, input, now);
  if (result.status !== "booked") throw new Error(result.status);
  const { rows } = await sql(
    "select id from appointment where starts_at = $1::timestamp at time zone 'America/Sao_Paulo'",
    [`${date} ${time}`],
  );
  return { id: rows[0].id as string, code: input.code };
}

describe("R37 and R45: the code", () => {
  test("R37: six digits, also with zeros on the left, pasted with a space", async () => {
    const code = await sent();
    expect(code).toMatch(/^\d{6}$/);
    expect(await check(` ${code.slice(0, 3)} ${code.slice(3)} `)).toMatchObject({
      status: "entered",
    });
    expect(await check("12345", now, mine)).toEqual({ status: "wrong" });
  });

  test("R45: only the answer of the request has the code; the database keeps an HMAC", async () => {
    const code = await sent();
    const [stored] = await rows("verification_code");
    expect(JSON.stringify(stored)).not.toContain(code);
    expect(stored.code_hash).not.toBe(createHash("sha256").update(code).digest("hex"));
    expect(stored.code_hash).not.toBe(createHash("sha256").update(`${mine}:${code}`).digest("hex"));
  });
});

describe("R38: the limits", () => {
  test("R38: valid at 4:59, expired at 5:00", async () => {
    expect(await check(await sent(), after(299))).toMatchObject({ status: "entered" });
    const code = await sent(after(3600));
    expect(await check(code, after(3600 + 300))).toEqual({ status: "wrong" });
  });

  test("R38: the fifth attempt counts, the sixth does not even with the right code", async () => {
    const code = await sent();
    for (let n = 0; n < 4; n++) expect(await check(wrongFor(code))).toEqual({ status: "wrong" });
    expect(await check(code)).toMatchObject({ status: "entered" });

    const next = await sent(after(60));
    for (let n = 0; n < 5; n++) await check(wrongFor(next), after(60));
    expect(await check(next, after(60))).toEqual({ status: "wrong" });
    expect((await rows("verification_code"))[1].attempts).toBe(5);
    expect(await rows("customer_access")).toHaveLength(1);
  });

  test("R38: one minute between two codes", async () => {
    await sent();
    expect(await ask(after(1))).toEqual({ status: "wait", seconds: 59 });
    expect(await ask(after(59))).toEqual({ status: "wait", seconds: 1 });
    expect(await ask(after(60))).toMatchObject({ status: "sent" });
    // Another contact does not wait
    expect(await ask(after(60), theirs)).toMatchObject({ status: "sent" });
  });

  test("R38: five codes in a running hour", async () => {
    for (let n = 0; n < 5; n++) await sent(after(n * 60));
    expect(await ask(after(5 * 60))).toEqual({ status: "too_many" });
    expect(await ask(after(3599))).toEqual({ status: "too_many" });
    // The first one is an hour old
    expect(await ask(after(3600))).toMatchObject({ status: "sent" });
    expect(await ask(after(3601))).toEqual({ status: "wait", seconds: 59 });
  });

  test("the old codes and the expired accesses of any contact are removed", async () => {
    await enter(theirs);
    await ask(after(24 * 60 * 60 + 1));
    expect((await rows("verification_code")).map((row) => row.contact)).toEqual([mine]);
    expect(await rows("customer_access")).toEqual([]);
  });
});

describe("R93: only the last code", () => {
  test("R93: the one before does not work anymore", async () => {
    const first = await sent();
    const second = await sent(after(60));
    if (first !== second) expect(await check(first, after(60))).toEqual({ status: "wrong" });
    expect(await check(second, after(60))).toMatchObject({ status: "entered" });
  });

  test("R93: wrong, expired, used and without attempts have the same answer", async () => {
    const code = await sent();
    const wrong = await check(wrongFor(code));
    const expired = await check(code, after(300));
    await check(code);
    const used = await check(code);
    const next = await sent(after(60));
    for (let n = 0; n < 5; n++) await check(wrongFor(next), after(60));
    const spent = await check(next, after(60));
    const never = await check("123456", now, theirs);
    for (const answer of [wrong, expired, used, spent, never]) {
      expect(answer).toStrictEqual({ status: "wrong" });
    }
  });

  test("what is not a code spends no attempt", async () => {
    await sent();
    for (const value of ["", "abcdef", "1234567", null, 123456, ["123456"]]) {
      expect(await check(value)).toEqual({ status: "wrong" });
    }
    expect((await rows("verification_code"))[0].attempts).toBe(0);
  });
});

describe("R39 and R66: what the request says", () => {
  test("R39: the same answer with and without appointments, but for the code", async () => {
    await booked("10:00");
    const withSome = await ask(now, mine);
    const without = await ask(now, theirs);
    const shape = (answer: typeof withSome) =>
      answer.status === "sent" ? { ...answer, phone: "", code: answer.code.length } : answer;
    expect(shape(withSome)).toStrictEqual(shape(without));
    expect(shape(await ask(after(1), mine))).toStrictEqual(shape(await ask(after(1), theirs)));
  });

  test("R66: a phone out of the range writes nothing", async () => {
    for (const [phone, error] of [
      ["11987654321", "not_example"],
      ["(11) 9000", "invalid"],
      ["", "required"],
      [null, "required"],
    ] as const) {
      expect(await ask(now, phone)).toEqual({ status: "invalid", error });
      expect(await check("123456", now, phone)).toEqual({ status: "wrong" });
    }
    expect(await rows("verification_code")).toEqual([]);
    expect(await ask(now, "(11) 90000-1111")).toMatchObject({ status: "sent", phone: mine });
  });
});

describe("R95: the access", () => {
  test("R95: valid at 29:59, over at 30:00, and using it does not renew it", async () => {
    const token = await enter();
    expect(await findAccess(db, token, after(1000))).toEqual({ kind: "phone", phone: mine });
    expect(await findAccess(db, token, after(1799))).toEqual({ kind: "phone", phone: mine });
    expect(await findAccess(db, token, after(1800))).toBeNull();
    expect(await listCustomerAppointments(db, token, after(1800))).toEqual({
      status: "no_access",
    });
  });

  test("R95: after leaving, the old value opens nothing", async () => {
    const token = await enter();
    const other = await enter(theirs);
    await endAccess(db, token);
    expect(await findAccess(db, token, now)).toBeNull();
    expect(await findAccess(db, other, now)).toEqual({ kind: "phone", phone: theirs });
    for (const value of [undefined, "", "x", newLinkCode()]) {
      expect(await findAccess(db, value, now)).toBeNull();
    }
  });
});

describe("R94 and R96: what the access opens", () => {
  test("R40, R94: the future scheduled ones of the phone, also the ones of the staff", async () => {
    const next = await booked("15:00");
    const soon = await booked("10:00");
    const byStaff = await bookByStaff(
      db,
      admin,
      request({ serviceId, barberId: caio, time: "11:00", customer: { phone: mine } }),
      now,
    );
    expect(byStaff.status).toBe("booked");
    await booked("13:00", theirs);
    const token = await enter();
    const list = await listCustomerAppointments(db, token, now);
    if (list.status !== "found") throw new Error(list.status);
    expect(list.appointments.map(({ time }) => time)).toEqual(["10:00", "11:00", "15:00"]);
    expect(Object.keys(list.appointments[0]).sort()).toEqual(
      ["barberName", "date", "id", "priceCents", "serviceName", "time"].sort(),
    );

    // Canceled, completed, past and already started are not in the list
    await cancelByShop(db, admin, soon.id, "Motivo de teste");
    await completeAppointment(db, admin, next.id, new Date("2027-01-06T00:00:00Z"));
    const later = await listCustomerAppointments(db, token, now);
    expect(later).toMatchObject({ appointments: [{ time: "11:00" }] });
    const started = new Date("2027-01-05T14:00:00Z"); // 11:00
    const fresh = await enter(mine, new Date("2027-01-05T13:45:00Z"));
    expect(await listCustomerAppointments(db, fresh, started)).toEqual({
      status: "found",
      appointments: [],
    });
  });

  test("R96: another phone, unknown, malformed, completed and started are all not found", async () => {
    const own = await booked("10:00");
    const other = await booked("13:00", theirs);
    const done = await booked("15:00");
    await completeAppointment(db, admin, done.id, new Date("2027-01-06T00:00:00Z"));
    const token = await enter();
    const open = (id: string, at = now, value = token) =>
      findCustomerAppointment(db, value, id, at);
    expect(await open(own.id)).toMatchObject({
      status: "found",
      appointment: { time: "10:00", status: "scheduled" },
    });
    // A completed one in the future only exists in a test: it is not shown, and canceling it
    // answers as the link does
    expect(await open(done.id)).toStrictEqual({ status: "not_found" });
    expect(await cancelWithAccess(db, token, done.id, now)).toMatchObject({ status: "closed" });
    for (const id of [other.id, randomUUID(), "x", ""]) {
      expect(await open(id)).toStrictEqual({ status: "not_found" });
      expect(await cancelWithAccess(db, token, id, now)).toStrictEqual({ status: "not_found" });
    }
    const fresh = await enter(mine, new Date("2027-01-05T13:00:00Z"));
    const started = new Date("2027-01-05T13:00:00Z"); // 10:00
    expect(await open(own.id, started, fresh)).toStrictEqual({ status: "not_found" });
    expect(await open(own.id, now, newLinkCode())).toEqual({ status: "no_access" });
    const { rows: states } = await sql(
      "select status, count(*)::int as n from appointment group by 1 order by 1",
    );
    expect(states).toEqual([
      { status: "completed", n: 1 },
      { status: "scheduled", n: 2 },
    ]);
  });
});

describe("R6 and R40: canceling with the access", () => {
  // Tuesday at 10:00 in São Paulo
  const start = new Date("2027-01-05T13:00:00Z");

  test("R6: with exactly two hours it cancels, with one second less it does not", async () => {
    const own = await booked("10:00");
    const limit = after(-2 * 60 * 60, start);
    const token = await enter(mine, after(-60, limit));
    expect(await cancelWithAccess(db, token, own.id, after(1, limit))).toMatchObject({
      status: "too_late",
      appointment: { status: "scheduled" },
    });
    expect(await cancelWithAccess(db, token, own.id, limit)).toMatchObject({
      status: "canceled",
      appointment: { status: "canceled_by_customer" },
    });
  });

  test("R40, R70: one event, no notice, the same answer again, and it is still seen", async () => {
    const own = await booked("10:00");
    const token = await enter();
    const notices = (await sql("select count(*)::int as n from notification")).rows[0].n;
    const first = await cancelWithAccess(db, token, own.id, now);
    expect(await cancelWithAccess(db, token, own.id, now)).toStrictEqual(first);
    const { rows: events } = await sql(
      "select actor, user_id from appointment_event where to_status = 'canceled_by_customer'",
    );
    expect(events).toEqual([{ actor: "customer", user_id: null }]);
    expect((await sql("select count(*)::int as n from notification")).rows[0].n).toBe(notices);
    expect(await findCustomerAppointment(db, token, own.id, now)).toMatchObject({
      appointment: { status: "canceled_by_customer" },
    });
    expect(await cancelByCustomer(db, own.code, now)).toMatchObject({ status: "canceled" });
  });

  test("R95: without access nothing changes", async () => {
    const own = await booked("10:00");
    const token = await enter();
    expect(await cancelWithAccess(db, token, own.id, after(1800))).toEqual({ status: "no_access" });
    expect((await sql("select status from appointment")).rows[0].status).toBe("scheduled");
  });
});

test("the code and the token are in no column, log or error in clear text", async () => {
  const printed: unknown[] = [];
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation((...args) => void printed.push(args)),
  );
  try {
    const code = await sent();
    const result = await check(code);
    if (result.status !== "entered") throw new Error(result.status);
    const stored = JSON.stringify([await rows("verification_code"), await rows("customer_access")]);
    expect(stored).not.toContain(result.token);
    expect(stored).not.toContain(`"${code}"`);

    // A refusal of the database: the error has no contact and no hash
    await sql("delete from verification_code");
    await sql(`create or replace function customer_test_failure() returns trigger language plpgsql
      as $$ begin raise exception 'forced'; end $$`);
    await sql(`create trigger customer_test_failure before insert on verification_code
      for each row execute function customer_test_failure()`);
    const error = await ask().catch((caught) => caught);
    await sql("drop trigger customer_test_failure on verification_code");
    await sql("drop function customer_test_failure");
    expect(inspect(error, { depth: null })).not.toMatch(/11900|[0-9a-f]{64}/);
    expect(JSON.stringify(printed)).not.toContain(result.token);
  } finally {
    spies.forEach((spy) => spy.mockRestore());
  }
});

// Short version of the races, a few rounds each
describe("R38, R40 and R93: simultaneous requests", () => {
  let race: Awaited<ReturnType<typeof racePool>>;
  beforeAll(async () => {
    race = await racePool(8);
  });
  afterAll(() => race.end());
  const eight = <T>(run: (n: number) => Promise<T>) =>
    Promise.all(Array.from({ length: 8 }, (_, n) => run(n)));
  async function rounds(round: (at: Date) => Promise<void>) {
    for (let n = 0; n < 4; n++) {
      await sql("delete from verification_code");
      await sql("delete from customer_access");
      await round(now);
    }
  }

  test("R38: eight requests make one code", () =>
    rounds(async (at) => {
      const results = await eight(() => requestCode(race.db, secret, mine, at));
      expect(results.filter((r) => r.status === "sent")).toHaveLength(1);
      expect(await rows("verification_code")).toHaveLength(1);
    }));

  test("R38: wrong checks with the right one never count more than five", () =>
    rounds(async (at) => {
      const code = await sent(at);
      const results = await eight((n) =>
        verifyCode(race.db, secret, { phone: mine, code: n ? wrongFor(code) : code }, at),
      );
      const entered = results.filter((r) => r.status === "entered").length;
      expect((await rows("verification_code"))[0].attempts).toBeLessThanOrEqual(5);
      expect(await rows("customer_access")).toHaveLength(entered);
    }));

  test("R38: eight right checks open one access", () =>
    rounds(async (at) => {
      const code = await sent(at);
      const results = await eight(() => verifyCode(race.db, secret, { phone: mine, code }, at));
      expect(results.filter((r) => r.status === "entered")).toHaveLength(1);
      expect(await rows("customer_access")).toHaveLength(1);
    }));

  test("R93: a new request with the check of the one before", () =>
    rounds(async (at) => {
      const code = await sent(at);
      const later = after(60, at);
      const [asked, checked] = await Promise.all([
        requestCode(race.db, secret, mine, later),
        verifyCode(race.db, secret, { phone: mine, code }, later),
      ]);
      expect(asked.status).toBe("sent");
      // Whichever came first, the old code does not work after the new one exists
      if (asked.status === "sent" && asked.code !== code) {
        expect(await check(code, later)).toEqual({ status: "wrong" });
      }
      expect(await rows("customer_access")).toHaveLength(checked.status === "entered" ? 1 : 0);
    }));

  test("R40: the access, the link and the shop cancel at once: one wins", () =>
    rounds(async () => {
      await sql("delete from notification");
      await sql("delete from appointment_event");
      await sql("delete from appointment");
      const own = await booked("10:00");
      const token = await enter();
      await Promise.all([
        cancelWithAccess(race.db, token, own.id, now),
        cancelByCustomer(race.db, own.code, now),
        cancelByShop(race.db, admin, own.id, "Motivo de teste"),
      ]);
      const { rows: changes } = await sql(
        "select count(*)::int as n from appointment_event where to_status <> 'scheduled'",
      );
      expect(changes[0].n).toBe(1);
    }));
});
