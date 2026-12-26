// The example of the public demo and the daily cleaning (R34, R109, R110, R112), against a real
// database. These tests erase every record of the test database, as the cleaning does
import { inspect } from "node:util";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { getAuth } from "@/server/auth";
import { checkAccess } from "@/server/auth/access";
import { addDays, bookableDates, wallClock, weekdayOf } from "@/server/booking/calendar";
import { parseCustomer, randomExamplePhone } from "@/server/booking/customer";
import { findFreeTimes } from "@/server/booking/offer";
import { startAccess } from "@/server/customer/access";
import { requestCode } from "@/server/customer/codes";
import { getDb, getPool } from "@/server/db/client";
import { buildExample, exampleBarbers, exampleServices } from "@/server/demo/example";
import { initDemo } from "@/server/demo/init";
import { resetDemo, type ResetStep } from "@/server/demo/reset";
import { demoUsers } from "@/server/demo/users";
import { handleDemoReset } from "@/server/http/demo-reset";
import { createBarberAccess } from "@/server/staff/barber-access";
import { newBarber, newService, request, sql, wipe } from "./booking-helpers";
import { createUser, post, signIn } from "./helpers";
import { book } from "@/server/booking/book";

const db = getDb();
const now = new Date("2027-01-04T07:00:00Z"); // Monday, 04:00 in São Paulo
const later = (hours: number) => new Date(now.getTime() + hours * 3_600_000);

const tables = [
  "appointment",
  "appointment_event",
  "notification",
  "customer_access",
  "customer_account",
  "verification_code",
  "time_off",
  "working_hours",
  "barber",
  "service",
  "visitor_usage",
  "verification",
  "rate_limit",
  "session",
  "account",
  '"user"',
  "demo_state",
];
const snapshot = async () => {
  const found = [];
  for (const table of tables) found.push((await sql(`select * from ${table} order by 1, 2`)).rows);
  return inspect(found, { depth: null, maxArrayLength: null, maxStringLength: null });
};
const rows = async (query: string) => (await sql(query)).rows;
const count = async (table: string) =>
  (await rows(`select count(*)::int as n from ${table}`))[0].n as number;

// Everything that R109 erases, and the users of every kind
async function eraseAll() {
  await wipe();
  for (const table of [
    "verification",
    "rate_limit",
    "session",
    "account",
    '"user"',
    "demo_state",
  ]) {
    await sql(`delete from ${table}`);
  }
}
const mark = () => sql("insert into demo_state (prepared_at) values ($1)", [now]);

beforeEach(async () => {
  vi.stubEnv("DEMO_MODE", "on");
  await eraseAll();
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => {
  await eraseAll();
  await getPool().end();
});

// One day of each weekday, the turn of a month and of a year, and the 29th of February
const todays = [
  ...[4, 5, 6, 7, 8, 9, 10].map((day) => `2027-01-${String(day).padStart(2, "0")}`),
  "2027-01-31",
  "2026-12-31",
  "2028-02-29",
];
const atDawn = (date: string) => new Date(`${date}T07:00:00Z`);
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

describe("R110: the example", () => {
  test.each(todays)("R110: obeys the rules of real data, on %s", (today) => {
    const at = atDawn(today);
    const example = buildExample(at);
    const { appointments, events, notices, timeOff } = example;

    expect(buildExample(at)).toEqual(example);
    for (const item of appointments) {
      const start = wallClock(item.startsAt);
      const end = wallClock(item.endsAt);
      const hours = example.workingHours.find(
        (one) => one.barberId === item.barberId && one.weekday === weekdayOf(start.date),
      )!;

      expect(start.date >= addDays(today, -7) && start.date <= addDays(today, 13)).toBe(true);
      expect(minutesOf(start.time) % 15).toBe(0);
      expect(minutesOf(start.time)).toBeGreaterThanOrEqual(minutesOf(hours.startsAt));
      expect(minutesOf(end.time)).toBeLessThanOrEqual(minutesOf(hours.endsAt));
      expect(item.endsAt <= timeOff.startsAt).toBe(true);
      expect(
        parseCustomer({
          firstName: item.customerFirstName,
          lastName: item.customerLastName,
          phone: item.customerPhone,
          email: item.customerEmail,
        }).ok,
      ).toBe(true);
      expect(Number(item.customerPhone.slice(-4))).toBeLessThan(100);

      // The events and notices that the system would have made
      const own = events.filter((event) => event.appointmentId === item.id);
      expect(own[0]).toMatchObject({ fromStatus: null, toStatus: "scheduled" });
      expect(own.at(-1)!.toStatus).toBe(item.status);
      expect(own.length).toBe(item.status === "scheduled" ? 1 : 2);
      expect(own.every((event) => event.createdAt <= at || event.createdAt <= item.endsAt)).toBe(
        true,
      );
      const channels = item.customerEmail ? 2 : 1;
      const kinds = item.status === "canceled_by_shop" ? 2 : 1;
      expect(notices.filter((one) => one.appointmentId === item.id)).toHaveLength(channels * kinds);
      expect(item.cancelReason === null).toBe(item.status !== "canceled_by_shop");

      if (start.date >= today) expect(item.status).toMatch(/^(scheduled|canceled)/);
      else expect(item.startsAt < at).toBe(true);
    }

    const busy = appointments
      .filter((item) => !item.status.startsWith("canceled"))
      .sort((a, b) => a.barberId.localeCompare(b.barberId) || +a.startsAt - +b.startsAt);
    for (let i = 1; i < busy.length; i++) {
      if (busy[i].barberId === busy[i - 1].barberId) {
        expect(busy[i].startsAt >= busy[i - 1].endsAt).toBe(true);
      }
    }
    // R28: at most two to come for a phone
    const toCome = new Map<string, number>();
    for (const item of appointments) {
      if (item.status !== "scheduled" || item.startsAt <= at) continue;
      toCome.set(item.customerPhone, (toCome.get(item.customerPhone) ?? 0) + 1);
    }
    expect(Math.max(...toCome.values())).toBeLessThanOrEqual(2);

    const past = appointments.filter((item) => wallClock(item.startsAt).date < today);
    expect(new Set(appointments.map((item) => item.status)).size).toBe(5);
    expect(past.filter((item) => item.status === "scheduled")).toHaveLength(1);
    expect(notices.some((one) => one.status === "failed")).toBe(true);
    expect(wallClock(timeOff.startsAt)).toEqual({ date: addDays(today, 20), time: "00:00" });
    expect(wallClock(timeOff.endsAt)).toEqual({ date: addDays(today, 23), time: "00:00" });
  });

  test.each(todays)(
    "R110: the database accepts it, with a free time every day, %s",
    async (day) => {
      const at = atDawn(day);
      await mark();
      expect(await resetDemo(db, at)).toBe("done");

      expect(await count("appointment")).toBe(buildExample(at).appointments.length);
      const open = bookableDates(at).filter((date) => ![0, 1].includes(weekdayOf(date)));
      for (const service of exampleServices) {
        const free = new Set<string>();
        for (const barber of exampleBarbers) {
          const found = await findFreeTimes(db, {
            serviceId: service.id,
            barberId: barber.id,
            now: at,
          });
          if (found.status !== "found") throw new Error(found.status);
          for (const one of found.days) if (one.times.length) free.add(one.date);
        }
        expect([...free].sort()).toEqual(open);
      }
    },
  );

  test("R110: a phone drawn for a visitor is never one of the example", () => {
    for (let i = 0; i < 20_000; i++) {
      expect(Number(randomExamplePhone().slice(-4))).toBeGreaterThanOrEqual(100);
    }
  });
});

// What a visitor and the real admin can leave behind
async function fill() {
  const admin = await createUser("admin");
  const { cookie } = await signIn(admin.email);
  await resetDemo(db, later(-48), { prepare: true });
  await post("/sign-in/demo", { role: "admin" });
  const serviceId = await newService("Extra", "15");
  const barberId = await newBarber("Extra");
  await createBarberAccess(db, async () => "hash", barberId, "extra@example.test");
  await createUser("barber");
  await createUser("customer");
  const input = request({
    serviceId,
    barberId,
    seen: { priceCents: 5000, durationMinutes: 15, shortNotice: false },
  });
  const booked = await book(db, input, later(-48), { forwardedFor: "203.0.113.9" });
  if (booked.status !== "booked") throw new Error(booked.status);
  const [{ id }] = await rows(
    `insert into customer_account (first_name, last_name, phone, created_at)
     values ('Pessoa', 'Exemplo', '11900005555', now()) returning id`,
  );
  await startAccess(db, { accountId: id }, now);
  await requestCode(db, "a-secret-with-more-than-32-characters!!", "11900006666", now);
  await sql(
    `insert into time_off (barber_id, starts_at, ends_at)
     values ($1, '2027-03-01T12:00:00Z', '2027-03-02T12:00:00Z')`,
    [barberId],
  );
  await sql("update session set ip_address = '203.0.113.9', user_agent = 'x'");
  return { admin, cookie };
}

describe("R109: the cleaning", () => {
  test("R109 and R34: leaves the example and the real admin, who stays signed in", async () => {
    const { admin, cookie } = await fill();

    expect(await resetDemo(db, now)).toBe("done");

    const example = buildExample(now);
    expect(await rows("select id, name, price_cents from service order by id")).toEqual(
      example.services.map(({ id, name, priceCents }) => ({ id, name, price_cents: priceCents })),
    );
    expect(await rows("select id, name, user_id from barber order by id")).toEqual(
      example.barbers.map(({ id, name }, i) => ({
        id,
        name,
        user_id: i === 0 ? demoUsers.barber.id : null,
      })),
    );
    expect(await count("appointment")).toBe(example.appointments.length);
    expect(await count("appointment_event")).toBe(example.events.length);
    expect(await count("notification")).toBe(example.notices.length);
    expect(await count("time_off")).toBe(1);
    expect(await count("working_hours")).toBe(example.workingHours.length);
    for (const table of [
      "customer_access",
      "customer_account",
      "verification_code",
      "visitor_usage",
      "verification",
      "rate_limit",
    ]) {
      expect(await count(table), table).toBe(0);
    }
    expect((await rows('select id from "user"')).map((row) => row.id).sort()).toEqual(
      [admin.id, demoUsers.admin.id, demoUsers.barber.id].sort(),
    );
    expect(await rows("select user_id, ip_address, user_agent from session")).toEqual([
      { user_id: admin.id, ip_address: null, user_agent: null },
    ]);
    expect(await rows("select user_id from account")).toEqual([{ user_id: admin.id }]);
    expect(await checkAccess(getAuth(), db, new Headers({ cookie }), ["admin"])).toMatchObject({
      status: "granted",
      userId: admin.id,
    });
    expect((await signIn(admin.email)).response.status).toBe(200);
  });

  test("R109: twice in a row, and after an hour, gives the same", async () => {
    await mark();
    expect(await resetDemo(db, now)).toBe("done");
    const data = () =>
      rows("select id, starts_at, status, customer_phone from appointment order by id");
    const first = await data();

    expect(await resetDemo(db, later(0.99))).toBe("already_done");
    expect(await resetDemo(db, later(1))).toBe("done");
    expect(await data()).toEqual(first);
  });

  test("R109: two at the same instant: one does it, the other finds it done", async () => {
    await mark();

    const results = await Promise.all([resetDemo(db, now), resetDemo(db, now)]);

    expect(results.sort()).toEqual(["already_done", "done"]);
    expect(await count("barber")).toBe(3);
  });

  test.each(["locked", "erased", "written"] satisfies ResetStep[])(
    "R109: a failure after the step '%s' keeps what there was",
    async (failed) => {
      await fill();
      const before = await snapshot();

      await expect(
        resetDemo(db, now, {
          afterStep: (step) => {
            if (step === failed) throw new Error("forced by the test");
          },
        }),
      ).rejects.toThrow("Database failure");

      expect((await snapshot()) === before).toBe(true);
    },
  );

  // The last insert of the example fails: what was erased before has to come back
  test("R109: a failure while the example is written keeps what there was", async () => {
    await fill();
    const before = await snapshot();
    await sql(`create function refuse_time_off() returns trigger language plpgsql as
      'begin raise exception ''refused by the test''; end'`);
    await sql(`create trigger refuse_time_off before insert on time_off
      for each row execute function refuse_time_off()`);

    try {
      await expect(resetDemo(db, now)).rejects.toThrow("Database failure");
    } finally {
      await sql("drop trigger refuse_time_off on time_off");
      await sql("drop function refuse_time_off");
    }
    expect((await snapshot()) === before).toBe(true);
  });

  test("R109: waits for whoever is writing, and gives up after some tries", async () => {
    await mark();
    const other = await getPool().connect();
    try {
      await other.query("begin");
      await other.query("lock table appointment in row exclusive mode");

      await expect(resetDemo(db, now)).rejects.toThrow("the tables stayed in use");
    } finally {
      await other.query("rollback");
      other.release();
    }
    expect(await count("barber")).toBe(0);
  });

  test("R109: whoever is done before the next try is waited out", async () => {
    await mark();
    const other = await getPool().connect();
    await other.query("begin");
    await other.query("lock table rate_limit in row exclusive mode");
    const done = resetDemo(db, now);
    await new Promise((resolve) => setTimeout(resolve, 500));
    await other.query("commit");
    other.release();

    expect(await done).toBe("done");
  });

  test("R112: without the mark nothing changes", async () => {
    await newService();
    await createUser("barber");
    const before = await snapshot();

    expect(await resetDemo(db, now)).toBe("not_prepared");
    expect((await snapshot()) === before).toBe(true);
  });

  test("R105: with the demo off nothing runs", async () => {
    await mark();
    vi.stubEnv("DEMO_MODE", undefined);

    expect(await resetDemo(db, now)).toBe("demo_off");
    expect(await count("barber")).toBe(0);
  });
});

describe("R109: the route of the schedule", () => {
  const secret = "s".repeat(40);
  const call = (authorization?: string, run = () => resetDemo(db, now)) =>
    handleDemoReset(
      new Request("http://localhost/api/demo/reset", {
        headers: authorization ? { authorization } : {},
      }),
      run,
    );
  const logged: string[] = [];
  beforeEach(async () => {
    vi.stubEnv("CRON_SECRET", secret);
    logged.length = 0;
    vi.spyOn(console, "log").mockImplementation((line) => void logged.push(String(line)));
    await mark();
  });
  afterEach(() => vi.restoreAllMocks());

  test("R109: runs with the secret, without cache, and logs the result and the time", async () => {
    const response = await call(`Bearer ${secret}`);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ result: "done" });
    expect(Object.keys(JSON.parse(logged[0])).sort()).toEqual(
      ["durationMs", "level", "requestId", "result", "route", "time"].sort(),
    );
  });

  test.each([
    ["no header", undefined],
    ["a wrong secret", `Bearer ${"t".repeat(40)}`],
    ["the secret without Bearer", secret],
    ["a part of the secret", `Bearer ${secret.slice(1)}`],
  ])("R109: refuses %s", async (_case, header) => {
    expect((await call(header)).status).toBe(401);
    expect(await count("barber")).toBe(0);
    expect(logged.join()).not.toContain(secret.slice(1));
  });

  test("R109: without a secret configured, refuses all", async () => {
    vi.stubEnv("CRON_SECRET", undefined);

    for (const header of [undefined, "Bearer ", "Bearer undefined"]) {
      expect((await call(header)).status).toBe(401);
    }
    expect(await count("barber")).toBe(0);
  });

  test("R105: with the demo off there is no route", async () => {
    vi.stubEnv("DEMO_MODE", undefined);

    expect((await call(`Bearer ${secret}`)).status).toBe(404);
    expect(await count("barber")).toBe(0);
  });

  test("R112: a database that was not prepared", async () => {
    await sql("delete from demo_state");

    expect(await (await call(`Bearer ${secret}`)).json()).toEqual({ result: "not_prepared" });
    expect(await count("barber")).toBe(0);
  });

  test("R109: a failure answers without detail", async () => {
    const response = await call(`Bearer ${secret}`, async () => {
      throw new Error("Zyxdetalhe");
    });
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(body).not.toContain("Zyxdetalhe");
    expect(logged.join()).not.toContain("Zyxdetalhe");
  });

  test("R109: only GET runs", async () => {
    const route = await import("@/app/api/demo/reset/route");

    expect(Object.keys(route).filter((key) => /^[A-Z]+$/.test(key))).toEqual(["GET", "HEAD"]);
    expect((await route.HEAD()).status).toBe(405);
    expect(await count("barber")).toBe(0);
  });
});

describe("R112: the command that prepares a database", () => {
  const url = "postgres://someone:Zyxsenha@db.example.test:5432/loja_demo";
  const printed: string[] = [];
  const run = (typed: string, interactive = true) =>
    initDemo(
      db,
      url,
      {
        interactive,
        print: (line) => printed.push(line),
        ask: async (question) => {
          printed.push(question);
          return typed;
        },
      },
      now,
    );
  beforeEach(async () => {
    printed.length = 0;
    await createUser("barber");
  });

  test("R112: shows the server and the database, never the user or the password", async () => {
    expect(await run("loja_demo")).toBe("done");

    const text = printed.join("\n");
    expect(text).toContain("db.example.test:5432");
    expect(text).toContain("loja_demo");
    expect(text).toContain("0 appointments, 1 barbers, 1 accounts");
    expect(text).not.toMatch(/someone|Zyxsenha/);
    expect(await count("demo_state")).toBe(1);
    expect(await count("barber")).toBe(3);
  });

  test.each([
    ["another name", "loja", true, "name_differs"],
    ["no name", "", true, "name_differs"],
    ["no interactive terminal", "loja_demo", false, "not_interactive"],
  ])("R112: refuses %s", async (_case, typed, interactive, refusal) => {
    const before = await snapshot();

    expect(await run(typed, interactive)).toBe(refusal);
    expect((await snapshot()) === before).toBe(true);
  });

  test("R105 and R112: refuses with the demo off", async () => {
    vi.stubEnv("DEMO_MODE", undefined);
    const before = await snapshot();

    expect(await run("loja_demo")).toBe("demo_off");
    expect((await snapshot()) === before).toBe(true);
  });
});
