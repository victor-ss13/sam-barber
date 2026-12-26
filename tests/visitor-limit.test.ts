// The limit of each visitor of the demo (R108), what is kept about the address (R111) and the
// code outside the demo (R105), against a real database
import { inspect } from "node:util";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { bookAction } from "@/app/(default)/agendar/actions";
import { requestCodeAction } from "@/app/(default)/entrar/actions";
import { staffBookAction } from "@/app/(default)/equipe/agenda/novo/actions";
import { book } from "@/server/booking/book";
import { newLinkCode } from "@/server/booking/link-code";
import { bookByStaff } from "@/server/booking/staff-booking";
import { startAccess } from "@/server/customer/access";
import { requestCode, requestEmailCode } from "@/server/customer/codes";
import { requestEmailChange, requestPhoneChange } from "@/server/customer/contacts";
import { getPool } from "@/server/db/client";
import { countedAddress } from "@/server/demo/address";
import { visitorValue } from "@/server/demo/limit";
import { db, newBarber, newService, now, phone, request, sql, wipe } from "./booking-helpers";
import { createDemoUsers, removeDemoUsers } from "./demo-helpers";
import { createUser, post, signIn } from "./helpers";

const incoming = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));
vi.mock("next/headers", () => ({
  headers: async () => incoming.headers,
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));

const secret = "test-only-secret-with-more-than-32-characters";
const address = "203.0.113.7";
const visit = { forwardedFor: address };
const times = Array.from(
  { length: 36 },
  (_, i) => `${String(9 + Math.floor(i / 4)).padStart(2, "0")}:${["00", "15", "30", "45"][i % 4]}`,
);

let serviceId = "";
let barberId = "";
let next = 0;
const logged: string[] = [];
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now });
  vi.stubEnv("DEMO_MODE", "on");
  for (const level of ["log", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...line) => void logged.push(inspect(line)));
  }
  logged.length = 0;
  next = 0;
  await wipe();
  serviceId = await newService("Sobrancelha", "15");
  barberId = await newBarber();
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await wipe(); // first: the events of an appointment point to who made it
  await removeDemoUsers();
});
afterAll(async () => {
  await wipe();
  await getPool().end();
});

// Another time and another phone each time, so that only the limit of the visitor is in the way
function booking(n = next++) {
  return request({
    serviceId,
    barberId,
    time: times[n],
    seen: { priceCents: 5000, durationMinutes: 15, shortNotice: false },
    customer: { phone: phone(n + 100) },
  });
}
const site = (from = visit, at = now) => book(db, booking(), at, from);
const code = (from = visit, at = now) => requestCode(db, secret, phone(next++ + 500), at, from);
const statuses = async (count: number, call: () => Promise<{ status: string }>) => {
  const found = [];
  for (let i = 0; i < count; i++) found.push((await call()).status);
  return found;
};
const usage = async () =>
  (await sql("select kind, day::text, count from visitor_usage order by kind, day, count"))
    .rows as { kind: string; day: string; count: number }[];
const count = async (table: string) =>
  (await sql(`select count(*)::int as n from ${table}`)).rows[0].n as number;

describe("R108: which address counts", () => {
  test.each([
    ["an IPv4", "203.0.113.7", "203.0.113.7"],
    ["the first of a list", " 203.0.113.7 , 10.0.0.1", "203.0.113.7"],
    ["an IPv6 by its first 64 bits", "2001:db8:1:2:3:4:5:6", "2001:db8:1:2"],
    ["the same /64 written short", "2001:DB8:0001:2::1", "2001:db8:1:2"],
    ["another /64", "2001:db8:1:3::1", "2001:db8:1:3"],
    ["a local one with a zone", "fe80::1%eth0", "fe80:0:0:0"],
    ["an IPv4 written as IPv6", "::ffff:203.0.113.7", "203.0.113.7"],
    ["no header", null, "unknown"],
    ["an empty header", "", "unknown"],
    ["garbage", "<script>", "unknown"],
    ["an address with a port", "203.0.113.7:80", "unknown"],
    ["a huge header", "x".repeat(100_000), "unknown"],
  ])("R108: %s", (_case, header, counted) => {
    expect(countedAddress(header)).toBe(counted);
  });
});

describe("R108: the limits of a day", () => {
  test("R108: the 10th booking by the site goes, the 11th does not", async () => {
    expect(await statuses(11, () => site())).toEqual([
      ...Array(10).fill("booked"),
      "visitor_limit",
    ]);
    expect(await count("appointment")).toBe(10);
    expect(await usage()).toEqual([{ kind: "booking", day: "2027-01-04", count: 10 }]);
  });

  test("R108: the 20th booking by the staff area goes, the 21st does not", async () => {
    const viewer = { role: "admin", userId: (await createUser("admin")).id, demo: true } as const;

    expect(await statuses(21, () => bookByStaff(db, viewer, booking(), now, visit))).toEqual([
      ...Array(20).fill("booked"),
      "visitor_limit",
    ]);
    expect(await count("appointment")).toBe(20);
  });

  test("R108: the real admin has no limit and is not counted", async () => {
    const viewer = { role: "admin", userId: (await createUser("admin")).id } as const;

    expect(await statuses(21, () => bookByStaff(db, viewer, booking(), now, visit))).toEqual(
      Array(21).fill("booked"),
    );
    expect(await usage()).toEqual([]);
  });

  test("R108: the 30th request of a code goes, the 31st does not", async () => {
    expect(await statuses(31, () => code())).toEqual([...Array(30).fill("sent"), "visitor_limit"]);
    expect(await count("verification_code")).toBe(30);
  });

  test("R108: another day of São Paulo begins the count again", async () => {
    // 23:59 and 00:00 in São Paulo: the same date in UTC
    const before = new Date("2027-01-05T02:59:00Z");
    const after = new Date("2027-01-05T03:00:00Z");
    await statuses(30, () => code(visit, before));

    expect((await code(visit, before)).status).toBe("visitor_limit");
    expect((await code(visit, after)).status).toBe("sent");
    expect((await usage()).map(({ day, count }) => [day, count])).toEqual([
      ["2027-01-04", 30],
      ["2027-01-05", 1],
    ]);
  });

  test("R108: each address has its count, and an IPv6 counts by its /64", async () => {
    await statuses(10, () => site({ forwardedFor: "2001:db8::1" }));

    expect((await site({ forwardedFor: "2001:db8::ffff" })).status).toBe("visitor_limit");
    expect((await site({ forwardedFor: "2001:db8:0:1::1" })).status).toBe("booked");
    expect((await site()).status).toBe("booked");
  });

  test("R108: who has no readable address shares one limit", async () => {
    await statuses(10, () => site({ forwardedFor: null as unknown as string }));

    expect((await site({ forwardedFor: "not an address" })).status).toBe("visitor_limit");
  });

  test("R108 and R64: sending an accepted booking again is confirmed with the limit full", async () => {
    const first = booking();
    expect((await book(db, first, now, visit)).status).toBe("booked");
    await statuses(9, () => site());

    expect((await book(db, first, now, visit)).status).toBe("booked");
    expect((await usage())[0].count).toBe(10);
  });

  test("R108: a refused booking does not count", async () => {
    const taken = booking();
    await book(db, taken, now, visit);

    const again = { ...booking(0), code: newLinkCode() };
    expect((await book(db, again, now, visit)).status).toBe("time_taken");
    const short = { ...booking(), seen: { ...taken.seen, priceCents: 1 } };
    expect((await book(db, short, now, visit)).status).toBe("service_changed");

    expect((await usage())[0].count).toBe(1);
  });

  test("R108: a booking that is undone does not count", async () => {
    await sql(`create function refuse_notice() returns trigger language plpgsql as
      'begin raise exception ''refused by the test''; end'`);
    await sql(`create trigger refuse_notice before insert on notification
      for each row execute function refuse_notice()`);

    await expect(site()).rejects.toThrow();
    await sql("drop trigger refuse_notice on notification");
    await sql("drop function refuse_notice");

    expect(await usage()).toEqual([]);
    expect(await count("appointment")).toBe(0);
  });

  test("R108 and R38: a code that R38 refuses does not count", async () => {
    await requestCode(db, secret, phone(1), now, visit);

    expect((await requestCode(db, secret, phone(1), now, visit)).status).toBe("wait");
    expect((await usage())[0].count).toBe(1);
  });
});

describe("R111: the address is not kept", () => {
  test("R111: neither in the database, nor in a log, nor in an error", async () => {
    await site();
    await code();
    const { rows } = await sql("select visitor from visitor_usage");
    const everything = [
      (await sql("select * from visitor_usage")).rows,
      (await sql("select * from appointment")).rows,
      (await sql("select * from verification_code")).rows,
    ];

    expect(rows.map((row) => row.visitor)).toEqual(
      Array(2).fill(visitorValue(address, "2027-01-04")),
    );
    expect(rows[0].visitor).toMatch(/^[0-9a-f]{64}$/);
    expect(visitorValue(address, "2027-01-05")).not.toBe(rows[0].visitor);
    expect(inspect(everything, { depth: null })).not.toContain(address);
    expect(logged.join()).not.toContain(address);
  });
});

describe("R108: the actions pass where the request came from", () => {
  const form = () => {
    const input = booking();
    const data = new FormData();
    const fields = {
      codigo: input.code,
      servico: serviceId,
      barbeiro: barberId,
      dia: input.date,
      hora: input.time,
      preco: "5000",
      duracao: "15",
      ...input.customer,
    };
    for (const [key, value] of Object.entries(fields)) data.set(key, String(value));
    return data;
  };
  const full = (kind: string, limit: number) =>
    sql("insert into visitor_usage (visitor, kind, day, count) values ($1, $2, $3, $4)", [
      visitorValue(address, "2027-01-04"),
      kind,
      "2027-01-04",
      limit,
    ]);
  beforeEach(() => {
    incoming.headers = new Headers({ "x-forwarded-for": address });
  });

  test("R108: the booking by the site", async () => {
    await full("booking", 10);

    expect(await bookAction(form())).toEqual({
      status: "confirm_again",
      message:
        "Você chegou ao limite de agendamentos de hoje nesta demonstração. Amanhã ele recomeça.",
    });
  });

  test.each(["admin", "barber"] as const)("R108: the booking by the visitor %s", async (role) => {
    await createDemoUsers(barberId);
    const response = await post("/sign-in/demo", { role });
    incoming.headers.set("cookie", response.headers.getSetCookie()[0].split(";")[0]);

    expect((await staffBookAction(form())).status).toBe("booked");
    expect(await usage()).toEqual([{ kind: "staff_booking", day: "2027-01-04", count: 1 }]);
  });

  test("R108: the booking by the real admin", async () => {
    const real = await createUser("admin");
    incoming.headers.set("cookie", (await signIn(real.email)).cookie);
    await full("staff_booking", 20);

    expect((await staffBookAction(form())).status).toBe("booked");
  });

  test("R108: the request of a code", async () => {
    await full("code", 30);

    expect(await requestCodeAction("phone", phone(1))).toEqual({
      status: "too_many",
      error: "Você chegou ao limite de códigos de hoje nesta demonstração. Amanhã ele recomeça.",
    });
  });
});

describe("R105: the demo off", () => {
  beforeEach(() => vi.stubEnv("DEMO_MODE", undefined));

  test("R105: no code is asked for, in any purpose, and nothing is written", async () => {
    const [{ id }] = (
      await sql(
        `insert into customer_account (first_name, last_name, phone, email, created_at)
         values ('Pessoa', 'Exemplo', $1, 'a@example.com', now()) returning id`,
        [phone(1)],
      )
    ).rows;
    const { token } = await startAccess(db, { accountId: id }, now);

    const answers = [
      await requestCode(db, secret, phone(2), now, visit),
      await requestEmailCode(db, secret, "b@example.com", now, visit),
      await requestEmailChange(db, secret, token, "c@example.com", now, visit),
      await requestPhoneChange(db, secret, token, { phone: phone(3), proof: "phone" }, now, visit),
    ];

    expect(answers).toEqual(Array(4).fill({ status: "unavailable" }));
    expect(await count("verification_code")).toBe(0);
    expect(await usage()).toEqual([]);
    expect(await requestCodeAction("phone", phone(4))).toEqual({
      status: "unavailable",
      error: "A entrada por código não está disponível no momento.",
    });
  });

  test("R105: nothing is counted", async () => {
    expect(await statuses(11, () => site())).toEqual(Array(11).fill("booked"));
    expect(await usage()).toEqual([]);
  });
});
