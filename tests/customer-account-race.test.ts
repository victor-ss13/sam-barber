// A short version of each dispute of the account. The long one, 300 rounds, ran outside the tests
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { getPool } from "@/server/db/client";
import { buildWorld, cases, runCase, size, type World } from "./account-races";
import { racePool, wipe } from "./booking-helpers";
import { createUser } from "./helpers";

let world: World;
let pool: Awaited<ReturnType<typeof racePool>>;
beforeAll(async () => {
  await wipe();
  world = await buildWorld({ role: "admin", userId: (await createUser("admin")).id });
  pool = await racePool(size);
}, 30_000);
afterAll(async () => {
  await pool.end();
  await wipe();
  await getPool().end();
});

describe("R97, R98, R100 to R102: simultaneous requests", () => {
  test.each(cases)(
    "R98: $name",
    async (entry) => {
      const { problems } = await runCase(entry, world, pool.db, 4);
      expect(problems).toEqual([]);
    },
    60_000,
  );
});
