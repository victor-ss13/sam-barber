import { afterAll, expect, test } from "vitest";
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
    "notification",
    "rate_limit",
    "service",
    "session",
    "user",
    "verification",
    "working_hours",
  ]);
});
