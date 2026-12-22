import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getEnv } from "../env";
import { describeError, log } from "../log";
import * as businessSchema from "./business-schema";
import * as authSchema from "./schema";

// Kept on globalThis so that hot reload in development does not open a new pool each time
const cache = globalThis as unknown as { pool?: Pool };

export function getPool() {
  if (!cache.pool) {
    // SSL comes from the address itself (?sslmode=verify-full)
    cache.pool = new Pool({
      connectionString: getEnv().DATABASE_URL,
      connectionTimeoutMillis: 15_000,
    });
    // Without a listener, a dropped idle connection ends the process
    cache.pool.on("error", (error) =>
      log("error", { result: "database_connection_lost", ...describeError(error) }),
    );
  }
  return cache.pool;
}

export const getDb = () => drizzle(getPool(), { schema: { ...authSchema, ...businessSchema } });
