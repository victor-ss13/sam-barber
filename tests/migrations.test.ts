import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, expect, test } from "vitest";
import { runMigrations } from "@/server/db/migrate";
import { getPool } from "@/server/db/client";
import { rebuildDatabase } from "./database";

afterAll(() => getPool().end());

test("the migrations create the database from nothing", async () => {
  await rebuildDatabase(process.env.DATABASE_URL!);

  const { rows } = await getPool().query(
    "select table_name from information_schema.tables where table_schema = 'public' order by 1",
  );
  expect(rows.map((row) => row.table_name)).toEqual([
    "account",
    "appointment",
    "appointment_event",
    "barber",
    "customer_access",
    "customer_account",
    "demo_state",
    "notification",
    "rate_limit",
    "service",
    "session",
    "time_off",
    "user",
    "verification",
    "verification_code",
    "visitor_usage",
    "working_hours",
  ]);
});

// The database as it was before the migration of that number
async function migrateBefore(index: number) {
  const folder = await mkdtemp(join(tmpdir(), "sam-barber-migrations-"));
  try {
    await cp("drizzle", folder, { recursive: true });
    const journalPath = join(folder, "meta", "_journal.json");
    const journal = JSON.parse(await readFile(journalPath, "utf8"));
    journal.entries = journal.entries.filter((entry: { idx: number }) => entry.idx < index);
    await writeFile(journalPath, JSON.stringify(journal));
    await migrate(drizzle(getPool()), { migrationsFolder: folder });
  } finally {
    await rm(folder, { recursive: true });
  }
}

test("0004 goes over a database with appointments, and the code before it still works", async () => {
  const pool = getPool();
  await pool.query("drop schema drizzle cascade; drop schema public cascade; create schema public");
  // The migrations as they were before this one
  await migrateBefore(4);

  await pool.query(`insert into barber (name) values ('Caio');
    insert into service (name, duration_minutes, price_cents) values ('Corte', 60, 5000)`);
  // What the published code writes: no column of the reason
  const insert = (hour: number, status: string, hash = hour) =>
    pool.query(
      `insert into appointment (barber_id, service_id, service_name, price_cents, starts_at,
         ends_at, status, customer_first_name, customer_last_name, customer_phone, cancel_token_hash)
       select b.id, s.id, 'Corte', 5000, t, t + interval '1 hour', $2, 'Pessoa', 'Exemplo',
         '11900000000', lpad($3::int::text, 64, '0')
       from barber b, service s,
         (select timestamptz '2027-01-05T00:00Z' + make_interval(hours => $1::int) as t) as x`,
      [hour, status, hash],
    );
  // The two states that exist before this slice
  for (let n = 0; n < 10; n++) await insert(n, n % 2 ? "canceled_by_customer" : "scheduled");
  const rows = async () =>
    (await pool.query("select * from appointment order by starts_at")).rows as object[];
  const constraints = async () =>
    (
      await pool.query(
        `select conname, pg_get_constraintdef(oid) as definition from pg_constraint
         where conrelid = 'appointment'::regclass and contype <> 'n' order by conname`,
      )
    ).rows as { conname: string; definition: string }[];
  const oid = async () =>
    (await pool.query("select 'appointment'::regclass::oid as id")).rows[0].id;
  const before = { rows: await rows(), constraints: await constraints(), oid: await oid() };
  expect(before.rows[0]).not.toHaveProperty("cancel_reason");

  await runMigrations(process.env.DATABASE_URL!);

  // The columns of 0004 and of 0007, both empty
  expect(await rows()).toEqual(
    before.rows.map((row) => ({ ...row, cancel_reason: null, customer_account_id: null })),
  );
  // The same table, with every constraint of before, the one written by hand included
  expect(await oid()).toBe(before.oid);
  const kept = await constraints();
  expect(kept).toEqual(expect.arrayContaining(before.constraints));
  expect(kept.map((one) => one.conname)).toContain("appointment_barber_overlap");
  // Two of 0004 and the foreign key of 0007
  expect(kept).toHaveLength(before.constraints.length + 3);

  await insert(20, "scheduled");
  await expect(insert(20, "scheduled", 21)).rejects.toMatchObject({
    constraint: "appointment_barber_overlap",
  });
  await pool.query(
    "update appointment set status = 'canceled_by_customer' where status = 'scheduled'",
  );
  // Leaves the database as the other files expect it
  await rebuildDatabase(process.env.DATABASE_URL!);
});

test("0005 goes over a database at 0004 with data and changes no existing row", async () => {
  const pool = getPool();
  await pool.query("drop schema drizzle cascade; drop schema public cascade; create schema public");
  await migrateBefore(5);
  await pool.query(`insert into barber (name) values ('Caio');
    insert into service (name, duration_minutes, price_cents) values ('Corte', 60, 5000);
    insert into working_hours (barber_id, weekday, position, starts_at, ends_at)
      select id, 1, 1, '09:00', '18:00' from barber;
    insert into appointment (barber_id, service_id, service_name, price_cents, starts_at, ends_at,
        customer_first_name, customer_last_name, customer_phone, cancel_token_hash)
      select b.id, s.id, 'Corte', 5000, '2027-01-05 13:00Z', '2027-01-05 14:00Z', 'Pessoa',
        'Exemplo', '11900000000', repeat('a', 64) from barber b, service s;
    insert into appointment_event (appointment_id, to_status, actor)
      select id, 'scheduled', 'customer' from appointment;
    insert into notification (appointment_id, channel, kind, status)
      select id, 'whatsapp', 'booked', 'simulated' from appointment`);
  const state = async () => {
    const tables = ["barber", "service", "working_hours", "appointment", "appointment_event"];
    const rows = [];
    for (const table of [...tables, "notification"]) {
      rows.push((await pool.query(`select * from ${table}`)).rows);
    }
    // The constraints and indexes of the tables that already existed
    const { rows: shape } = await pool.query(
      `select conrelid::regclass::text as on_table, conname, pg_get_constraintdef(oid) as definition
       from pg_constraint where connamespace = 'public'::regnamespace
         and conrelid::regclass::text not in
           ('time_off', 'verification_code', 'customer_access', 'customer_account', 'demo_state',
            'visitor_usage')
         and conname not in ('appointment_customer_account_id_customer_account_id_fk', 'user_demo_check', 'user_demo_not_null')
       order by 1, 2`,
    );
    return { rows, shape };
  };
  const before = await state();

  await runMigrations(process.env.DATABASE_URL!);

  // The appointment gained an empty column in 0007, and nothing else changed
  before.rows[3] = before.rows[3].map((row) => ({ ...row, customer_account_id: null }));
  expect(await state()).toEqual(before);
  const { rows } = await pool.query(
    "select conname from pg_constraint where conname like 'time_off%'",
  );
  expect(rows.map((row) => row.conname)).toContain("time_off_barber_overlap");
  await rebuildDatabase(process.env.DATABASE_URL!);
});

test("0006 goes over a database at 0005 with data and changes no existing row", async () => {
  const pool = getPool();
  await pool.query("drop schema drizzle cascade; drop schema public cascade; create schema public");
  await migrateBefore(6);
  await pool.query(`insert into barber (name) values ('Caio');
    insert into time_off (barber_id, starts_at, ends_at)
      select id, '2027-02-01 03:00Z', '2027-02-02 03:00Z' from barber`);
  const state = async () => ({
    barbers: (await pool.query("select * from barber")).rows,
    timeOff: (await pool.query("select * from time_off")).rows,
    // The constraints of the tables that already existed
    shape: (
      await pool.query(
        `select conrelid::regclass::text as on_table, conname, pg_get_constraintdef(oid) as definition
         from pg_constraint where connamespace = 'public'::regnamespace
           and conrelid::regclass::text not in
             ('verification_code', 'customer_access', 'customer_account', 'demo_state', 'visitor_usage')
           and conname not in ('appointment_customer_account_id_customer_account_id_fk', 'user_demo_check', 'user_demo_not_null')
         order by 1, 2`,
      )
    ).rows,
  });
  const before = await state();

  await runMigrations(process.env.DATABASE_URL!);

  expect(await state()).toEqual(before);
  await rebuildDatabase(process.env.DATABASE_URL!);
});

test("0007 goes over a database at 0006 with data, and the code before it still works", async () => {
  const pool = getPool();
  await pool.query("drop schema drizzle cascade; drop schema public cascade; create schema public");
  await migrateBefore(7);
  await pool.query(`insert into barber (name) values ('Caio');
    insert into service (name, duration_minutes, price_cents) values ('Corte', 60, 5000);
    insert into appointment (barber_id, service_id, service_name, price_cents, starts_at, ends_at,
        customer_first_name, customer_last_name, customer_phone, cancel_token_hash)
      select b.id, s.id, 'Corte', 5000, '2027-01-05 13:00Z', '2027-01-05 14:00Z', 'Pessoa',
        'Exemplo', '11900000000', repeat('a', 64) from barber b, service s;
    insert into time_off (barber_id, starts_at, ends_at)
      select id, '2027-02-01 03:00Z', '2027-02-02 03:00Z' from barber;
    insert into verification_code (contact, code_hash, created_at, expires_at)
      values ('11900000000', repeat('b', 64), now(), now() + interval '5 minutes')`);
  // What the published code writes: an access with a phone and no column of the account
  const access = (hash: string) =>
    pool.query(
      `insert into customer_access (phone, token_hash, created_at, expires_at)
       values ('11900000000', repeat($1, 64), now(), now() + interval '30 minutes')`,
      [hash],
    );
  await access("c");
  const tables = ["barber", "service", "appointment", "time_off", "verification_code"];
  const state = async () => {
    const rows: Record<string, object[]> = {};
    for (const table of [...tables, "customer_access"]) {
      rows[table] = (await pool.query(`select * from ${table} order by 1`)).rows;
    }
    return rows;
  };
  const before = await state();

  await runMigrations(process.env.DATABASE_URL!);

  expect(await state()).toEqual({
    ...before,
    appointment: before.appointment.map((row) => ({ ...row, customer_account_id: null })),
    customer_access: before.customer_access.map((row) => ({ ...row, account_id: null })),
  });
  await access("d");
  const { rows } = await pool.query(
    `select conname from pg_constraint where conname in ('appointment_barber_overlap',
       'time_off_barber_overlap', 'customer_access_subject_check') order by 1`,
  );
  expect(rows.map((row) => row.conname)).toEqual([
    "appointment_barber_overlap",
    "customer_access_subject_check",
    "time_off_barber_overlap",
  ]);
  await rebuildDatabase(process.env.DATABASE_URL!);
});

test("R111 and R112: 0008 goes over a database at 0007 with data, and changes none of it", async () => {
  const pool = getPool();
  await pool.query("drop schema drizzle cascade; drop schema public cascade; create schema public");
  await migrateBefore(8);
  await pool.query(`insert into "user" (name, email, role, updated_at)
      values ('admin', 'admin@example.test', 'admin', now()),
        ('cliente', 'cliente@example.test', 'customer', now());
    insert into session (user_id, token, expires_at, updated_at, ip_address, user_agent)
      select id, 'token-' || name, now() + interval '1 day', now(), '203.0.113.9', 'Navegador'
      from "user";
    insert into barber (name) values ('Caio');
    insert into service (name, duration_minutes, price_cents) values ('Corte', 60, 5000)`);
  const tables = ['"user"', "session", "barber", "service"];
  const state = async () => {
    const rows: Record<string, object[]> = {};
    for (const table of tables) {
      rows[table] = (await pool.query(`select * from ${table} order by 1`)).rows;
    }
    return rows;
  };
  const before = await state();

  await runMigrations(process.env.DATABASE_URL!);

  expect(await state()).toEqual({
    ...before,
    '"user"': before['"user"'].map((row) => ({ ...row, demo: false })),
  });
  // R112: the mark of a database of the demo comes empty, and holds one row at most
  const count = async (table: string) =>
    (await pool.query(`select count(*)::int as n from ${table}`)).rows[0].n;
  expect(await count("demo_state")).toBe(0);
  await pool.query("insert into demo_state (prepared_at) values (now())");
  const second = [
    "insert into demo_state (prepared_at) values (now())",
    "insert into demo_state (id, prepared_at) values (false, now())",
  ];
  for (const insert of second) await expect(pool.query(insert)).rejects.toThrow(/demo_state/);
  // R106: a customer is never a user of the demo
  await expect(pool.query(`update "user" set demo = true where role = 'customer'`)).rejects.toThrow(
    "user_demo_check",
  );
  await pool.query(`update "user" set demo = true where role = 'admin'`);
  // R111: the limit keeps a derived value, never an address
  await expect(
    pool.query(`insert into visitor_usage values ('203.0.113.9', 'code', '2027-01-05', 1)`),
  ).rejects.toThrow("visitor_usage_visitor_check");
  await rebuildDatabase(process.env.DATABASE_URL!);
});
