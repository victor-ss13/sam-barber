// The disputes around the account: what runs at once, and what must be true afterwards. Each case
// answers which side came first, so that whoever runs it can see that both happen
import type { Viewer } from "@/server/auth/viewer";
import { book, type BookingResult } from "@/server/booking/book";
import type { Database } from "@/server/booking/offer";
import { bookByStaff } from "@/server/booking/staff-booking";
import { createTimeOff } from "@/server/booking/time-off";
import { createAccount, deleteAccount } from "@/server/customer/account";
import { cancelWithAccess } from "@/server/customer/appointments";
import {
  changePhone,
  confirmEmail,
  requestEmailChange,
  requestPhoneChange,
} from "@/server/customer/contacts";
import { enter, forgetCodes, newAccount, secret } from "./account-helpers";
import { db, newBarber, newService, now, request, sql, wipeAppointments } from "./booking-helpers";

export const size = 8;
const one = "11900001111";
const two = "11900002222";
const target = "11900005555";
const email = "pessoa@example.com";

export type World = { serviceId: string; barbers: string[]; admin: Viewer };

export async function buildWorld(admin: Viewer): Promise<World> {
  const serviceId = await newService("Corte", "30");
  const barbers = [];
  for (let n = 0; n < size; n++) barbers.push(await newBarber(`Barbeiro ${n}`));
  return { serviceId, barbers, admin };
}

async function reset() {
  await wipeAppointments();
  await sql("delete from time_off");
  await sql("delete from customer_access");
  await sql("delete from customer_account");
  await forgetCodes();
}

// Who goes first changes from one round to the next, and by chance
async function together<T>(tasks: (() => Promise<T>)[], round: number): Promise<T[]> {
  const order = tasks.map((_, n) => (n + round) % tasks.length);
  if (round % 3 === 0) order.reverse();
  const results: T[] = Array(tasks.length);
  await Promise.all(order.map(async (n) => (results[n] = await tasks[n]())));
  return results;
}

// Some start a few milliseconds later, by chance, to vary who locks first
const later =
  <T>(task: () => Promise<T>, spread = 25) =>
  async () => {
    await new Promise((done) => setTimeout(done, Math.random() * spread));
    return task();
  };

const details = (world: World, n: number, date = "2027-01-22") => ({
  ...request({ serviceId: world.serviceId, barberId: world.barbers[n], date, time: "10:00" }),
  seen: { priceCents: 5000, durationMinutes: 30, shortNotice: false },
});
const withPhone = (world: World, n: number, phone: string) => {
  const input = details(world, n);
  return { ...input, customer: { ...input.customer, phone } };
};

// Booked before the account existed (joined afterwards, so the row was written again) or after
async function sides(): Promise<string[]> {
  const { rows } = await sql(
    `select distinct case when a.xmin::text = e.xmin::text then 'inserted' else 'joined' end as side
     from appointment a join appointment_event e on e.appointment_id = a.id
     where a.customer_account_id is not null and e.from_status is null`,
  );
  return rows.map((row) => row.side as string);
}

export async function violations() {
  const { rows } = await sql(
    `select
      (select count(*)::int from appointment a join customer_account c on c.phone = a.customer_phone
        where a.status = 'scheduled' and a.starts_at > $1
          and a.customer_account_id is distinct from c.id) as outside,
      (select count(*)::int from appointment a join customer_account c on c.id = a.customer_account_id
        where a.status = 'scheduled' and a.starts_at > $1 and a.customer_phone <> c.phone) as wrong_phone,
      (select count(*)::int from appointment a join appointment b
        on a.barber_id = b.barber_id and a.id < b.id and a.status = 'scheduled'
          and b.status = 'scheduled' and a.starts_at < b.ends_at and b.starts_at < a.ends_at) as overlap`,
    [now],
  );
  return rows[0] as { outside: number; wrong_phone: number; overlap: number };
}

const creation = { firstName: "Pessoa", lastName: "Exemplo", email: "" };

async function createAndBook(world: World, pool: Database, round: number, staff: boolean) {
  const tokens = [await enter(one), await enter(one)];
  const booking = (n: number) => () =>
    staff
      ? bookByStaff(pool, world.admin, withPhone(world, n, one), now)
      : book(pool, withPhone(world, n, one), now);
  const tasks: (() => Promise<{ status: string }>)[] = [
    ...tokens.map((token) => later(() => createAccount(pool, token, creation, now))),
    ...[0, 1, 2, 3, 4, 5].map((n) => later(booking(n))),
  ];
  await together(tasks, round);
  return sides();
}

type Prepared = { token: string; phone: string };
async function emailAccount(phone: string, address: string): Promise<Prepared> {
  const token = await newAccount(phone);
  await forgetCodes();
  const asked = await requestEmailChange(db, secret, token, address, now);
  if (asked.status !== "sent") throw new Error(asked.status);
  await confirmEmail(db, secret, token, { email: address, code: asked.code }, now);
  return { token, phone };
}

// Asks and confirms in one go: of the requests to the same contact, one gets the code
const moveTo = (pool: Database, token: string, phone: string) => async () => {
  const input = { phone, proof: "email" };
  const asked = await requestPhoneChange(pool, secret, token, input, now);
  if (asked.status !== "sent") return { status: asked.status };
  const codes = { newCode: asked.newCode, proofCode: asked.proofCode };
  return changePhone(pool, secret, token, { ...input, ...codes }, now);
};

export const cases: {
  name: string;
  // The sides that must be seen at least once in many rounds
  expected: string[];
  run: (world: World, pool: Database, round: number) => Promise<string[]>;
}[] = [
  {
    name: "create the same account",
    expected: ["first", "second"],
    async run(_, pool, round) {
      const tokens = [await enter(one), await enter(one)];
      const results = await together(
        Array.from(
          { length: size },
          (__, n) => () => createAccount(pool, tokens[n % 2], creation, now),
        ),
        round,
      );
      const created = results.flatMap((result, n) => (result.status === "created" ? [n % 2] : []));
      const { rows } = await sql("select count(*)::int as n from customer_account");
      if (created.length !== 1 || rows[0].n !== 1) throw new Error("not exactly one account");
      return [created[0] ? "second" : "first"];
    },
  },
  {
    name: "create an account and book by the site",
    expected: ["inserted", "joined"],
    run: (world, pool, round) => createAndBook(world, pool, round, false),
  },
  {
    name: "create an account and book by the staff",
    expected: ["inserted", "joined"],
    run: (world, pool, round) => createAndBook(world, pool, round, true),
  },
  {
    name: "delete the account and book while connected",
    expected: ["booked", "disconnected"],
    async run(world, pool, round) {
      const token = await newAccount(one);
      const results = await together<{ status: string }>(
        [
          later(() => deleteAccount(pool, token, now)),
          ...[0, 1, 2, 3, 4, 5, 6].map((n) =>
            later(() =>
              book(pool, { ...withPhone(world, n, two), accessToken: token, connected: true }, now),
            ),
          ),
        ],
        round,
      );
      // R28: at most two of them
      return results
        .map((result) => result.status as BookingResult["status"] | "deleted")
        .filter((status) => status === "booked" || status === "disconnected");
    },
  },
  {
    name: "change the number and book with the old and the new",
    expected: ["inserted", "joined"],
    async run(world, pool, round) {
      const { token } = await emailAccount(one, email);
      const spread = 90; // the change comes after its request, so the bookings spread further
      await forgetCodes();
      await together<{ status: string }>(
        [
          later(moveTo(pool, token, two)),
          ...[0, 1, 2].map((n) =>
            later(() => bookByStaff(pool, world.admin, withPhone(world, n, one), now), spread),
          ),
          ...[3, 4, 5].map((n) =>
            later(() => bookByStaff(pool, world.admin, withPhone(world, n, two), now), spread),
          ),
          later(
            () =>
              book(pool, { ...withPhone(world, 6, one), accessToken: token, connected: true }, now),
            spread,
          ),
        ],
        round,
      );
      const { rows } = await sql("select phone from customer_account");
      if (rows[0].phone !== two) throw new Error("the number did not change");
      return sides();
    },
  },
  {
    name: "two accounts changing to the same number",
    expected: ["first", "second"],
    async run(_, pool, round) {
      const a = await emailAccount(one, email);
      const b = await emailAccount(two, "outra@example.com");
      await forgetCodes();
      const results = await together(
        Array.from({ length: size }, (__, n) => moveTo(pool, n % 2 ? b.token : a.token, target)),
        round,
      );
      const won = results.flatMap((result, n) => (result.status === "changed" ? [n % 2] : []));
      const { rows } = await sql("select 1 from customer_account where phone = $1", [target]);
      if (won.length !== 1 || rows.length !== 1) throw new Error("not exactly one took it");
      return [won[0] ? "second" : "first"];
    },
  },
  {
    name: "two accounts changing to each other's number",
    expected: ["taken"],
    async run(_, pool, round) {
      const a = await emailAccount(one, email);
      const b = await emailAccount(two, "outra@example.com");
      await forgetCodes();
      const results = await together<{ status: string }>(
        Array.from({ length: size }, (__, n) =>
          moveTo(pool, n % 2 ? b.token : a.token, n % 2 ? one : two),
        ),
        round,
      );
      const { rows } = await sql("select phone from customer_account order by email");
      if (rows[0].phone !== two || rows[1].phone !== one) throw new Error("a number moved");
      return results.flatMap((result) => (result.status === "taken" ? ["taken"] : []));
    },
  },
  {
    name: "two accounts confirming the same e-mail",
    expected: ["first", "second"],
    async run(_, pool, round) {
      const tokens = [await newAccount(one), await newAccount(two)];
      await forgetCodes();
      const results = await together(
        Array.from({ length: size }, (__, n) => async () => {
          const token = tokens[n % 2];
          const asked = await requestEmailChange(pool, secret, token, email, now);
          if (asked.status !== "sent") return { status: asked.status };
          return confirmEmail(pool, secret, token, { email, code: asked.code }, now);
        }),
        round,
      );
      const won = results.flatMap((result, n) => (result.status === "confirmed" ? [n % 2] : []));
      const { rows } = await sql(
        "select 1 from customer_account where email_confirmed_at is not null",
      );
      if (won.length !== 1 || rows.length !== 1) throw new Error("not exactly one confirmed");
      return [won[0] ? "second" : "first"];
    },
  },
  {
    name: "create an account and register a time off over its appointments",
    expected: ["canceled inside", "canceled outside"],
    async run(world, pool, round) {
      const ids: string[] = [];
      for (const time of ["10:00", "11:00", "12:00"]) {
        const input = { ...withPhone(world, 0, one), time };
        const result = await bookByStaff(db, world.admin, input, now);
        if (result.status !== "booked") throw new Error(result.status);
      }
      for (const row of (await sql("select id from appointment")).rows) ids.push(row.id);
      const token = await enter(one);
      const period = { kind: "days", firstDay: "2027-01-22", lastDay: "2027-01-22" };
      const off = () => createTimeOff(pool, world.admin, world.barbers[0], period, ids, now);
      await together<{ status: string }>(
        [
          later(() => createAccount(pool, token, creation, now)),
          ...Array.from({ length: size - 1 }, (__, n) => later(off)),
        ],
        round,
      );
      const { rows } = await sql("select status, customer_account_id from appointment");
      if (rows.some((row) => row.status !== "canceled_by_shop")) throw new Error("not canceled");
      return rows.map((row) => (row.customer_account_id ? "canceled inside" : "canceled outside"));
    },
  },
  {
    name: "delete the account and cancel",
    expected: ["canceled", "no_access"],
    async run(world, pool, round) {
      const token = await newAccount(one);
      const booked = await bookByStaff(db, world.admin, withPhone(world, 0, one), now);
      if (booked.status !== "booked") throw new Error(booked.status);
      const id = (await sql("select id from appointment")).rows[0].id as string;
      const results = await together<{ status: string }>(
        [
          later(() => deleteAccount(pool, token, now)),
          ...Array.from({ length: size - 1 }, (__, n) =>
            later(() => cancelWithAccess(pool, token, id, now)),
          ),
        ],
        round,
      );
      return results
        .map((result) => result.status)
        .filter((status) => status === "canceled" || status === "no_access");
    },
  },
];

export async function runCase(
  entry: (typeof cases)[number],
  world: World,
  pool: Database,
  rounds: number,
) {
  const seen = new Map<string, number>();
  const problems: string[] = [];
  for (let round = 0; round < rounds; round++) {
    await reset();
    try {
      for (const side of await entry.run(world, pool, round)) {
        seen.set(side, (seen.get(side) ?? 0) + 1);
      }
      const found = await violations();
      if (found.outside || found.wrong_phone || found.overlap) {
        problems.push(`round ${round}: ${JSON.stringify(found)}`);
      }
    } catch (error) {
      const { code, message } = error as { code?: string; message: string };
      problems.push(`round ${round}: ${code ?? ""} ${message.slice(0, 80)}`);
    }
  }
  await reset();
  return { seen: Object.fromEntries(seen), problems };
}
