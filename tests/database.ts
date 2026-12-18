import { Pool } from "pg";
import { runMigrations } from "@/server/db/migrate";

// Empties the test database and builds it again from the migrations only
export async function rebuildDatabase(databaseUrl: string) {
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    // "drizzle" is the schema where the applied migrations are recorded
    await pool.query("drop schema if exists drizzle cascade");
    await pool.query("drop schema if exists public cascade");
    await pool.query("create schema public");
  } finally {
    await pool.end();
  }
  await runMigrations(databaseUrl);
}
