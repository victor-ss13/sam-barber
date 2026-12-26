import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { BookingInput } from "@/server/booking/book";
import { newLinkCode } from "@/server/booking/link-code";
import type { Database } from "@/server/booking/offer";
import { createService } from "@/server/catalog/services";
import * as businessSchema from "@/server/db/business-schema";
import { getDb, getPool } from "@/server/db/client";
import * as authSchema from "@/server/db/schema";
import { createBarber } from "@/server/staff/barbers";

export const db = getDb();
export const sql = (text: string, values: unknown[] = []) => getPool().query(text, values);

export const now = new Date("2027-01-04T15:00:00Z"); // Monday, 12:00 in São Paulo

export type Periods = [string, string][];
export const everyDay = (periods: Periods = [["09:00", "18:00"]]) =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    periods: periods.map(([start, end]) => ({ start, end })),
  }));

export async function newService(name = "Corte", duration = "60", price = "50") {
  const result = await createService(db, { name, duration, price });
  if (result.status !== "created") throw new Error(result.status);
  return result.service.id;
}

export async function newBarber(name = "Caio", periods?: Periods) {
  const result = await createBarber(db, { name, hours: everyDay(periods) });
  if (result.status !== "created") throw new Error(result.status);
  return result.id;
}

// The default is Tuesday, 2027-01-05, at 10:00, with a service of 60 minutes and R$ 50
export const request = (
  overrides: Partial<Omit<BookingInput, "customer">> & {
    serviceId: string;
    barberId: string;
    customer?: Partial<BookingInput["customer"]>;
  },
): BookingInput => ({
  code: newLinkCode(),
  date: "2027-01-05",
  time: "10:00",
  seen: { priceCents: 5000, durationMinutes: 60, shortNotice: false },
  ...overrides,
  customer: {
    firstName: "Pessoa",
    lastName: "Exemplo",
    phone: "(11) 90000-0000",
    email: "",
    ...overrides.customer,
  },
});

// A phone per number, so that R28 does not get in the way of other rules
export const phone = (n: number) => `1190000${String(n).padStart(4, "0")}`;

// Straight in the database, for the states that a test needs as a starting point. The reason goes
// along because the database demands it (R78)
export const setStatus = (status: string) =>
  sql(
    `update appointment set status = $1::text,
       cancel_reason = case when $1::text = 'canceled_by_shop' then 'Motivo de teste' end`,
    [status],
  );

export async function counts() {
  const { rows } = await sql(
    `select (select count(*)::int from appointment) as appointments,
            (select count(*)::int from appointment_event) as events,
            (select count(*)::int from notification) as notices`,
  );
  return rows[0] as { appointments: number; events: number; notices: number };
}

// Enough connections for the requests to be really simultaneous, all open before the race
export async function racePool(size: number) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: size });
  await Promise.all(Array.from({ length: size }, () => pool.query("select pg_sleep(0.05)")));
  const raceDb: Database = drizzle(pool, { schema: { ...authSchema, ...businessSchema } });
  return { db: raceDb, end: () => pool.end() };
}

export async function wipeAppointments() {
  await sql("delete from notification");
  await sql("delete from appointment_event");
  await sql("delete from appointment");
}
export async function wipe() {
  await wipeAppointments();
  await sql("delete from customer_access");
  await sql("delete from customer_account");
  await sql("delete from verification_code");
  await sql("delete from time_off");
  await sql("delete from working_hours");
  await sql("delete from barber");
  await sql("delete from service");
  await sql("delete from visitor_usage");
}
