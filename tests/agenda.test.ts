import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { requireViewer } from "@/app/_auth/require-viewer";
import { findViewer, type Viewer } from "@/server/auth/viewer";
import { findAgendaItem, readAgenda } from "@/server/booking/agenda";
import { agendaDay, neighborDays } from "@/server/booking/calendar";
import { hashLinkCode, newLinkCode } from "@/server/booking/link-code";
import { maskName, maskPhone } from "@/server/booking/mask";
import * as businessSchema from "@/server/db/business-schema";
import { getPool } from "@/server/db/client";
import * as authSchema from "@/server/db/schema";
import { setBarberActive } from "@/server/staff/barbers";
import { db, newBarber, newService, now, phone, sql, wipe } from "./booking-helpers";
import { createUser, signIn } from "./helpers";

const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => request.headers }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
  forbidden: () => {
    throw new Error("forbidden");
  },
}));

const day = "2027-01-05"; // Tuesday
const userId = randomUUID(); // the reads do not use it
const admin: Viewer = { role: "admin", userId };
const as = (barberId: string): Viewer => ({ role: "barber", userId, barberId });

// Easy to find in a text, and made up
const secrets = {
  lastName: "Zyxsobrenome",
  phone: "11900008642",
  email: "zyxcorreio@example.com",
  hash: hashLinkCode("a code of this file"),
};
const leaks = (value: unknown) => {
  const text = inspect(value, { depth: null, showHidden: true }) + JSON.stringify(value);
  return Object.entries(secrets).flatMap(([name, secret]) => (text.includes(secret) ? [name] : []));
};

let serviceId = "";
let a = "";
let b = "";
beforeEach(async () => {
  await wipe();
  serviceId = await newService();
  a = await newBarber("Ana");
  b = await newBarber("Beto");
});
afterAll(async () => {
  await wipe();
  await getPool().end();
});

type Row = {
  barberId: string;
  at?: string; // on the clock of São Paulo
  minutes?: number;
  status?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  email?: string;
  hash?: string;
};
async function insert({ barberId, at = `${day} 10:00`, minutes = 60, ...row }: Row) {
  const { rows } = await sql(
    `insert into appointment (barber_id, service_id, service_name, price_cents, starts_at, ends_at,
       status, customer_first_name, customer_last_name, customer_phone, customer_email, cancel_token_hash,
       cancel_reason)
     select $1, $2, 'Corte', 5000, t, t + make_interval(mins => $4), $5, $6, $7, $8, $9, $10,
       case when $5 = 'canceled_by_shop' then 'Zyxmotivo' end
     from (select $3::timestamp at time zone 'America/Sao_Paulo' as t) as x returning id`,
    [
      barberId,
      serviceId,
      at,
      minutes,
      row.status ?? "scheduled",
      row.firstName ?? "Pessoa",
      row.lastName ?? "Exemplo",
      row.phone ?? phone(1),
      row.email ?? null,
      row.hash ?? hashLinkCode(newLinkCode()),
    ],
  );
  return rows[0].id as string;
}
const agenda = (viewer: Viewer, date = day, at = now) => readAgenda(db, viewer, { date, now: at });
const idsOf = (barbers: Awaited<ReturnType<typeof agenda>>) =>
  barbers.map((one) => [one.name, one.appointments.map((item) => item.id)]);

describe("R12: whose agenda", () => {
  test("a barber gets only their own, and the admin gets all", async () => {
    const mine = await insert({ barberId: a });
    const other = await insert({ barberId: b });
    await insert({ barberId: b, at: `${day} 12:00`, status: "canceled_by_customer" });

    const own = await agenda(as(a));
    expect(idsOf(own)).toEqual([["Ana", [mine]]]);
    expect(own[0].canceled).toEqual([]);
    expect(idsOf(await agenda(admin))).toEqual([
      ["Ana", [mine]],
      ["Beto", [other]],
    ]);
    expect(await findAgendaItem(db, as(a), other, now)).toBeNull();
    expect(await findAgendaItem(db, as(a), mine, now)).toMatchObject({ id: mine });
    expect(await findAgendaItem(db, admin, other, now)).toMatchObject({ barberName: "Beto" });
  });

  // The result alone would not show a query that reads everything and hides it afterwards
  test("the rows of another barber do not even leave the database", async () => {
    const mine = await insert({ barberId: a });
    const other = await insert({ barberId: b, ...secrets });
    const answered: unknown[] = [];
    const watched = drizzle(
      {
        query: async (...args: [string, unknown[]]) => {
          const result = await getPool().query(...args);
          answered.push(result.rows);
          return result;
        },
      } as unknown as ReturnType<typeof getPool>,
      { schema: { ...authSchema, ...businessSchema } },
    ) as unknown as typeof db;

    await readAgenda(watched, as(a), { date: day, now });
    await findAgendaItem(watched, as(a), other, now);
    const text = inspect(answered, { depth: null });
    expect(answered).toHaveLength(4); // the last one is the time off (R92)
    expect(text.includes(mine)).toBe(true);
    expect([other, b, "Beto"].filter((value) => text.includes(value))).toEqual([]);
    expect(leaks(answered)).toEqual([]);

    // The admin reads the row, but never the hash or the e-mail; the phone only in the details
    answered.length = 0;
    await readAgenda(watched, admin, { date: day, now });
    expect(leaks(answered)).toEqual(["lastName"]);
    await findAgendaItem(watched, admin, other, now);
    expect(leaks(answered)).toEqual(["lastName", "phone"]);
  });

  test("a viewer without a valid barber sees nothing", async () => {
    const id = await insert({ barberId: a });
    // What the types forbid, in case they are ever bypassed
    for (const viewer of [
      as(randomUUID()),
      { role: "barber" },
      { role: "customer" },
      { role: "ADMIN", barberId: undefined },
      {},
    ] as Viewer[]) {
      expect(await agenda(viewer)).toEqual([]);
      expect(await findAgendaItem(db, viewer, id, now)).toBeNull();
    }
  });

  test("the barber deactivated after the access check sees nothing", async () => {
    const id = await insert({ barberId: a, at: "2027-01-03 10:00" });
    await setBarberActive(db, a, false, now);
    expect(await agenda(as(a), "2027-01-03")).toEqual([]);
    expect(await findAgendaItem(db, as(a), id, now)).toBeNull();
  });
});

test("R75: of another barber, unknown and malformed have the same answer", async () => {
  const other = await insert({ barberId: b });
  const answers = await Promise.all(
    [other, randomUUID(), "x", "", `${other}'`, "../equipe"].map((id) =>
      findAgendaItem(db, as(a), id, now),
    ),
  );
  expect(answers).toEqual(answers.map(() => null));
});

describe("R44, R54 and R55: who becomes a viewer", () => {
  const enter = () => requireViewer("/equipe");
  async function signedIn(role: "admin" | "barber" | "customer") {
    const user = await createUser(role);
    request.headers = new Headers({ cookie: (await signIn(user.email)).cookie });
    return user;
  }
  afterEach(() => {
    request.headers = new Headers();
  });

  test("the admin and the barber, by the id of the user", async () => {
    const { id } = await signedIn("admin");
    expect(await enter()).toEqual({ role: "admin", userId: id });
    const { id: userId, barberId } = await signedIn("barber");
    // Names of barbers sent by the browser change nothing
    request.headers.set("x-barbeiro", b);
    request.headers.set("referer", `http://localhost:3000/equipe?barbeiro=${b}`);
    expect(await enter()).toEqual({ role: "barber", userId, barberId });
  });

  test("an anonymous visitor and a customer do not", async () => {
    request.headers = new Headers();
    await expect(enter()).rejects.toThrow("redirect /equipe/entrar");
    const { id } = await signedIn("customer");
    await expect(enter()).rejects.toThrow("forbidden");
    expect(await findViewer(db, id)).toBeNull();
    expect(await findViewer(db, randomUUID())).toBeNull();
  });

  test.each([
    ["a provisional password", 'update "user" set must_change_password = true where id = $1'],
    ["a deactivated barber", "update barber set active = false where user_id = $1"],
    ["no barber record", "update barber set user_id = null where user_id = $1"],
  ])("%s does not", async (reason, change) => {
    const { id } = await signedIn("barber");
    await sql(change, [id]);
    await expect(enter()).rejects.toThrow(
      reason === "a provisional password" ? "redirect /equipe/senha" : "forbidden",
    );
    // Also when the first check is skipped
    expect(await findViewer(db, id)).toBeNull();
  });
});

describe("R76: the mask", () => {
  test.each([
    ["E", "Pessoa E•••"],
    ["Exemplo", "Pessoa E•••"],
    ["Ávila", "Pessoa Á•••"],
    ["A\u0301vila", "Pessoa A\u0301•••"], // the accent as a separate character
    ["👨‍👩‍👧 Silva", "Pessoa 👨‍👩‍👧•••"],
    ["de Souza Lima", "Pessoa d•••"],
  ])("last name %#", (lastName, masked) => {
    expect(maskName("Pessoa", lastName).masked).toBe(masked);
  });

  test.each([
    ["Ana", "Ana E•••"],
    ["Ana Silva", "Ana E•••"],
    ["  Ana   Maria Silva ", "Ana E•••"],
    ["Ana\u00a0Silva", "Ana E•••"], // the space that does not break the line
    ["a".repeat(200), `${"a".repeat(200)} E•••`],
  ])("only the first word of the name %#", (firstName, masked) => {
    const result = maskName(firstName, "Exemplo");
    expect(result.masked).toBe(masked);
    expect(JSON.stringify(result)).not.toMatch(/Silva|Maria|Exemplo/);
  });

  test("phone", () => {
    expect(maskPhone("11900000000")).toEqual({ lastDigits: "00", masked: "(11) 9••••-••00" });
  });

  test("nothing complete comes out of the reads", async () => {
    const id = await insert({ barberId: a, ...secrets });
    await insert({
      barberId: a,
      ...secrets,
      hash: hashLinkCode(newLinkCode()),
      status: "canceled_by_customer",
    });
    // The search itself finds what is there
    expect(leaks((await sql("select * from appointment")).rows)).toHaveLength(4);

    for (const viewer of [admin, as(a)]) {
      const day = await agenda(viewer);
      const details = await findAgendaItem(db, viewer, id, now);
      expect(day[0].appointments[0].customer.masked).toBe("Pessoa Z•••");
      expect(details!.customerPhone.masked).toBe("(11) 9••••-••42");
      expect(leaks([day, details])).toEqual([]);
      expect(Object.keys(day[0].appointments[0]).sort()).toEqual(
        "awaitingResult customer endsAt id priceCents serviceName startsAt status".split(" "),
      );
    }
  });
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

  test("00:00 and 23:45 are in the right day", async () => {
    expect(new Date().getTimezoneOffset()).toBe(zone === "UTC" ? 0 : -540);
    const at = (text: string) => insert({ barberId: a, at: text, minutes: 15 });
    const before = await at("2027-01-04 23:45");
    const first = await at("2027-01-05 00:00");
    const last = await at("2027-01-05 23:45");
    const after = await at("2027-01-06 00:00");
    expect(idsOf(await agenda(as(a), "2027-01-04"))).toEqual([["Ana", [before]]]);
    expect(idsOf(await agenda(as(a)))).toEqual([["Ana", [first, last]]]);
    expect(idsOf(await agenda(as(a), "2027-01-06"))).toEqual([["Ana", [after]]]);
  });

  test("R72: without a date it is today in São Paulo, also when UTC is already tomorrow", () => {
    const today = (instant: string) => agendaDay(undefined, new Date(instant));
    expect(today("2027-01-05T00:00:00Z")).toEqual({ date: "2027-01-04", invalid: false }); // 21:00
    expect(today("2027-01-05T02:59:59Z").date).toBe("2027-01-04"); // 23:59:59
    expect(today("2027-01-05T03:00:00Z").date).toBe("2027-01-05");
  });

  test("R52: the working hours are the ones of that weekday", async () => {
    await sql("delete from working_hours where barber_id = $1 and weekday <> 2", [a]);
    await sql(
      `insert into working_hours (barber_id, weekday, position, starts_at, ends_at)
       values ($1, 2, 2, '19:00', '20:30')`,
      [a],
    );
    expect((await agenda(as(a)))[0].periods).toEqual([
      { start: "09:00", end: "18:00" },
      { start: "19:00", end: "20:30" },
    ]);
    expect((await agenda(as(a), "2027-01-06"))[0].periods).toEqual([]);
  });
});

describe("R72: the day and the barbers", () => {
  test("a real date is kept, past or future", () => {
    for (const date of ["2020-02-29", "2027-01-05", "2031-12-31"]) {
      expect(agendaDay(date, now)).toEqual({ date, invalid: false });
    }
  });

  test.each([["amanhã"], [""], ["2027-02-30"], ["2027-1-5"], ["0000-01-01"], [[day, day]]])(
    "%j opens today, with a notice",
    (param) => {
      expect(agendaDay(param, now)).toEqual({ date: "2027-01-04", invalid: true });
    },
  );

  test("no link leads to a date that the agenda refuses", () => {
    expect(neighborDays("2027-01-01")).toEqual({ previous: "2026-12-31", next: "2027-01-02" });
    expect(neighborDays("2000-01-01")).toEqual({ previous: null, next: "2000-01-02" });
    expect(neighborDays("2999-12-31")).toEqual({ previous: "2999-12-30", next: null });
    for (const date of ["2000-01-01", "2999-12-31"]) {
      expect(agendaDay(date, now)).toEqual({ date, invalid: false });
    }
  });

  test("a deactivated barber appears only in the days with an appointment", async () => {
    const id = await insert({ barberId: b, at: "2027-01-03 10:00", status: "completed" });
    await insert({ barberId: b, at: "2027-01-02 10:00", status: "canceled_by_shop" });
    await setBarberActive(db, b, false, now);
    expect(idsOf(await agenda(admin, "2027-01-03"))).toEqual([
      ["Ana", []],
      ["Beto", [id]],
    ]);
    expect((await agenda(admin, "2027-01-02"))[1]).toMatchObject({ name: "Beto", canceled: [{}] });
    expect(idsOf(await agenda(admin))).toEqual([["Ana", []]]);
  });
});

describe("R73: the reminder", () => {
  const end = new Date("2027-01-05T14:00:00Z"); // 11:00 in São Paulo
  test("starts exactly at the end", async () => {
    const id = await insert({ barberId: a });
    for (const [at, awaitingResult] of [
      [new Date(end.getTime() - 1000), false],
      [end, true],
    ] as const) {
      const expected = { status: "scheduled", awaitingResult };
      expect((await agenda(as(a), day, at))[0].appointments[0]).toMatchObject(expected);
      expect(await findAgendaItem(db, as(a), id, at)).toMatchObject(expected);
    }
  });

  test.each(["completed", "no_show", "canceled_by_customer", "canceled_by_shop"])(
    "never for %s",
    async (status) => {
      const id = await insert({ barberId: a, status });
      const later = new Date("2028-01-01T00:00:00Z");
      expect(await findAgendaItem(db, admin, id, later)).toMatchObject({
        status,
        awaitingResult: false,
      });
    },
  );
});

test("R74: a canceled one and the new one at the same time are each in their place", async () => {
  const canceled = await insert({ barberId: a, status: "canceled_by_customer" });
  const byShop = await insert({ barberId: a, status: "canceled_by_shop" });
  const late = await insert({ barberId: a, at: `${day} 15:00` });
  const current = await insert({ barberId: a });
  const [ana] = await agenda(as(a));
  expect(ana.appointments.map((item) => item.id)).toEqual([current, late]);
  expect(ana.canceled.map((item) => item.id)).toEqual([canceled, byShop]);
});

test("R78: the reason is in the details, for whoever sees the agenda, and never in the day", async () => {
  const id = await insert({ barberId: a, status: "canceled_by_shop" });
  for (const viewer of [admin, as(a)]) {
    expect(await findAgendaItem(db, viewer, id, now)).toMatchObject({ cancelReason: "Zyxmotivo" });
    expect(inspect(await agenda(viewer), { depth: null }).includes("Zyxmotivo")).toBe(false);
  }
  expect(await findAgendaItem(db, as(b), id, now)).toBeNull();
  const scheduled = await insert({ barberId: a });
  expect(await findAgendaItem(db, admin, scheduled, now)).toMatchObject({ cancelReason: null });
});

test("R25: a later change of the service does not change the agenda", async () => {
  const id = await insert({ barberId: a });
  const before = [await agenda(admin), await findAgendaItem(db, admin, id, now)];
  await sql("update service set name = 'Outro', price_cents = 1, duration_minutes = 15");
  expect([await agenda(admin), await findAgendaItem(db, admin, id, now)]).toEqual(before);
  expect(before[1]).toMatchObject({ serviceName: "Corte", priceCents: 5000 });
});

test("the number of queries is the same with 1 and with 10 barbers", async () => {
  let queries = 0;
  const counted = drizzle(getPool(), {
    schema: { ...authSchema, ...businessSchema },
    logger: { logQuery: () => void queries++ },
  });
  const read = async () => {
    queries = 0;
    const barbers = await readAgenda(counted, admin, { date: day, now });
    return [barbers.length, queries];
  };
  await insert({ barberId: a });
  await sql("update barber set active = false where id = $1", [b]);
  expect(await read()).toEqual([1, 3]); // the third one reads the time off (R92)
  await sql("update barber set active = true where id = $1", [b]);
  for (let n = 3; n <= 10; n++) await insert({ barberId: await newBarber(`Barbeiro ${n}`) });
  expect(await read()).toEqual([10, 3]);
});

test("no log and no error has personal data", async () => {
  const id = await insert({ barberId: a, ...secrets });
  const printed: unknown[] = [];
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation((...parts) => void printed.push(...parts)),
  );
  try {
    await agenda(admin);
    await findAgendaItem(db, admin, id, now);
    // A row in the message of the error, as Postgres does when it refuses one
    const failure = Object.assign(new Error(`row (${Object.values(secrets).join()})`), {
      code: "57014",
    });
    const broken = drizzle(
      { query: () => Promise.reject(failure) } as unknown as ReturnType<typeof getPool>,
      { schema: { ...authSchema, ...businessSchema } },
    ) as unknown as typeof db;
    for (const read of [
      () => readAgenda(broken, admin, { date: day, now }),
      () => findAgendaItem(broken, admin, id, now),
    ]) {
      const error = await read().catch((caught) => caught);
      expect(error).toMatchObject({ code: "57014" });
      expect(leaks(error)).toEqual([]);
    }
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
  expect(printed).toEqual([]);
});
