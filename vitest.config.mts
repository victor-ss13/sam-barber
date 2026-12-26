import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { safeTestDatabaseUrl } from "./tests/test-database";

if (existsSync(".env")) process.loadEnvFile(".env");
// The tests turn the demo on by themselves: the switch of the .env of the computer does not count
delete process.env.DEMO_MODE;
delete process.env.CRON_SECRET;

// Throws before any test when the address is not a disposable database
const testDatabaseUrl = safeTestDatabaseUrl(process.env);

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    // One database for all files
    fileParallelism: false,
    // A cloud database may take a while to wake up
    testTimeout: 60_000,
    hookTimeout: 120_000,
    env: {
      // From here on, the application code only sees the test database
      DATABASE_URL: testDatabaseUrl,
      TEST_DATABASE_URL: testDatabaseUrl,
      BETTER_AUTH_SECRET: "test-only-secret-with-more-than-32-characters",
      BETTER_AUTH_URL: "http://localhost:3000",
    },
  },
});
