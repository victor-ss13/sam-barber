import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, test } from "vitest";
import { findViewer } from "@/server/auth/viewer";
import { listNotices, type Notice } from "@/server/booking/notices";
import { getPool } from "@/server/db/client";
import { db, newBarber, newService, sql, wipe } from "./booking-helpers";
import { createUser } from "./helpers";

const admin = { role: "admin" as const, userId: randomUUID() };

let appointmentIds: string[] = [];
beforeEach(async () => {
  await wipe();
  appointmentIds = [];
});
afterAll(async () => {
  await wipe();
  await getPool().end();
});

// One appointment has room for 4 notices. The first notice is the oldest, one second apart
async function insertNotices(total: number, { from = 0, failed = [] as number[] } = {}) {
  if (!appointmentIds.length) {
    const [barberId, serviceId] = [await newBarber(), await newService()];
    const { rows } = await sql(
      `insert into appointment (barber_id, service_id, service_name, price_cents, starts_at,
         ends_at, status, customer_first_name, customer_last_name, customer_phone, customer_email,
         cancel_token_hash, cancel_reason)
       select $1, $2, 'Corte', 5000, day, day + interval '1 hour', 'canceled_by_shop',
         'Zuleica Segunda', 'Quaresma', '11900007391', 'zuleica@example.com',
         encode(sha256(day::text::bytea), 'hex'), 'Zyxmotivo'
       from generate_series(timestamptz '2027-01-05 13:00Z', '2027-02-28', '1 day') as day
       returning id`,
      [barberId, serviceId],
    );
    appointmentIds = rows.map((row) => row.id);
  }
  for (let n = from; n < from + total; n++) {
    await sql(
      `insert into notification (appointment_id, channel, kind, status, created_at)
       values ($1, $2, $3, $4, timestamptz '2027-01-04 12:00:00.000123Z' + $5 * interval '1 second')`,
      [
        appointmentIds[Math.floor(n / 4)],
        n % 2 ? "email" : "whatsapp",
        n % 4 > 1 ? "canceled" : "booked",
        failed.includes(n) ? "failed" : "simulated",
        n,
      ],
    );
  }
}

async function page(options: { failedOnly?: boolean; after?: unknown } = {}) {
  const result = await listNotices(db, admin, { failedOnly: false, ...options });
  if (result.status !== "found") throw new Error(result.status);
  return result;
}
const keyOf = (notice: Notice) => `${notice.appointmentId} ${notice.kind} ${notice.channel}`;
async function allPages(failedOnly = false) {
  const pages: Notice[][] = [];
  let after: string | null = null;
  do {
    const { notices, older }: Awaited<ReturnType<typeof page>> = await page({ failedOnly, after });
    pages.push(notices);
    after = older;
  } while (after);
  return pages;
}
const stored = async (where = "true") =>
  (
    await sql(
      `select appointment_id || ' ' || kind || ' ' || channel as key from notification
       where ${where} order by created_at desc, id desc`,
    )
  ).rows.map((row) => row.key);

test("R84: only the admin", async () => {
  await insertNotices(1);
  const barber = { role: "barber" as const, userId: randomUUID(), barberId: randomUUID() };
  expect(await listNotices(db, barber, { failedOnly: false })).toEqual({ status: "not_allowed" });
});

test("R44, R54, R55 and R84: whoever is blocked has no Viewer to ask with", async () => {
  expect(await findViewer(db, randomUUID())).toBeNull();
  expect(await findViewer(db, (await createUser("customer")).id)).toBeNull();
  for (const change of [
    'update "user" set must_change_password = true where id = $1',
    "update barber set active = false where user_id = $1",
    "update barber set user_id = null where user_id = $1",
  ]) {
    const { id } = await createUser("barber");
    expect(await findViewer(db, id)).toMatchObject({ role: "barber" });
    await sql(change, [id]);
    expect(await findViewer(db, id), change).toBeNull();
  }
});

test("R76 and R84: only the masked customer, without phone, e-mail, reason and hash", async () => {
  await insertNotices(2, { failed: [1] });
  const { notices } = await page();
  expect(notices[0]).toEqual({
    createdAt: new Date("2027-01-04T12:00:01.000Z"),
    kind: "booked",
    channel: "email",
    status: "failed",
    appointmentId: appointmentIds[0],
    serviceName: "Corte",
    barberName: "Caio",
    startsAt: new Date("2027-01-05T13:00:00Z"),
    customer: { firstWord: "Zuleica", lastInitial: "Q", masked: "Zuleica Q•••" },
  });
  const text = JSON.stringify(notices);
  const { rows } = await sql("select cancel_token_hash as hash from appointment");
  const hidden = ["Segunda", "Quaresma", "7391", "zuleica@", "Zyxmotivo", "Pessoa"];
  expect([...hidden, ...rows.map((row) => row.hash)].some((part) => text.includes(part))).toBe(
    false,
  );
});

test("R84: 0, 50, 51 and 120 notices, from the newest to the oldest", async () => {
  expect(await page()).toEqual({ status: "found", notices: [], older: null });
  let from = 0;
  for (const [total, sizes] of [
    [50, [50]],
    [51, [50, 1]],
    [120, [50, 50, 20]],
  ] as const) {
    await insertNotices(total - from, { from });
    from = total;
    const pages = await allPages();
    expect(pages.map((notices) => notices.length)).toEqual(sizes);
    expect(pages.flat().map(keyOf)).toEqual(await stored());
  }
});

test("R30 and R84: only the ones that failed, also in the next pages", async () => {
  const failed = Array.from({ length: 60 }, (_, n) => n * 2);
  await insertNotices(120, { failed });
  const pages = await allPages(true);
  expect(pages.map((notices) => notices.length)).toEqual([50, 10]);
  expect(pages.flat().every((notice) => notice.status === "failed")).toBe(true);
  expect(pages.flat().map(keyOf)).toEqual(await stored("status = 'failed'"));
});

test("R84: notices of the same instant, and of the same millisecond, do not repeat or vanish", async () => {
  await insertNotices(120);
  const same = "timestamptz '2027-01-04 12:00:00.000500Z'";
  await sql(`update notification set created_at = ${same}`);
  expect((await allPages()).flat().map(keyOf)).toEqual(await stored());
  await sql(
    `update notification n set created_at = ${same} + place * interval '1 microsecond'
     from (select id, row_number() over (order by random()) as place from notification) p
     where p.id = n.id`,
  );
  expect((await allPages()).flat().map(keyOf)).toEqual(await stored());
});

test("R84: a notice that arrives between two pages moves nothing", async () => {
  await insertNotices(100);
  const before = await stored();
  const first = await page();
  await insertNotices(3, { from: 100 });
  const second = await page({ after: first.older });
  expect([...first.notices, ...second.notices].map(keyOf)).toEqual(before);
  expect(second.older).toBeNull();
});

test("R84: a malformed cursor opens the first page", async () => {
  await insertNotices(60);
  const first = await page();
  const id = randomUUID();
  for (const after of [
    "",
    "x",
    id,
    `.${id}`,
    `1.${id}x`,
    `-1.${id}`,
    `1e3.${id}`,
    `99999999999999999.${id}`,
    `${first.older}'--`,
    `${first.older}\n`,
    [first.older],
    null,
    {},
  ]) {
    expect(await page({ after })).toEqual(first);
  }
  // well formed, even if there is no such notice: what is older than that instant
  expect((await page({ after: `0.${id}` })).notices).toEqual([]);
  expect((await page({ after: `9999999999999999.${id}` })).notices).toEqual(first.notices);
});
