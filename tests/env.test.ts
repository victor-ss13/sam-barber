import { describe, expect, test } from "vitest";
import { parseEnv } from "@/server/env";
import { safeTestDatabaseUrl } from "./test-database";

const valid = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/app",
  BETTER_AUTH_SECRET: "s".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
};

describe("environment variables", () => {
  test.each(Object.keys(valid))("a missing %s is named in the error", (name) => {
    expect(() => parseEnv({ ...valid, [name]: undefined })).toThrow(name);
  });

  test("an invalid value is not shown", () => {
    const error = () => parseEnv({ ...valid, BETTER_AUTH_SECRET: "short-value" });

    expect(error).toThrow("BETTER_AUTH_SECRET");
    expect(error).not.toThrow("short-value");
  });
});

describe("R105: the switch of the demo", () => {
  test('R105: absent is off and "on" is on', () => {
    expect(parseEnv(valid).DEMO_MODE).toBeUndefined();
    expect(parseEnv({ ...valid, DEMO_MODE: "on" }).DEMO_MODE).toBe("on");
  });

  test.each(["off", "true", "ON", "1", ""])('R105: "%s" is a configuration error', (value) => {
    expect(() => parseEnv({ ...valid, DEMO_MODE: value })).toThrow(/: DEMO_MODE$/);
  });

  test("CRON_SECRET is optional, and has 32 characters or more when it is there", () => {
    expect(parseEnv(valid).CRON_SECRET).toBeUndefined();
    expect(parseEnv({ ...valid, CRON_SECRET: "c".repeat(32) }).CRON_SECRET).toHaveLength(32);
    const short = () => parseEnv({ ...valid, CRON_SECRET: "c".repeat(31) });
    expect(short).toThrow(/: CRON_SECRET$/);
  });
});

describe("the tests refuse to run", () => {
  const app = "postgresql://user:pass@localhost:5432/app";

  test.each([
    ["without TEST_DATABASE_URL", undefined, app],
    ["on a database not ending in _test", "postgresql://user:pass@localhost:5432/other", app],
    [
      "on the same database as the application",
      "postgresql://other:pass@localhost/app_test",
      "postgresql://user:pass@localhost:5432/app_test",
    ],
    [
      "when a parameter replaces the database",
      "postgresql://user:pass@localhost/app_test?dbname=app",
      app,
    ],
  ])("%s", (_case, testUrl, devUrl) => {
    expect(() =>
      safeTestDatabaseUrl({ TEST_DATABASE_URL: testUrl, DATABASE_URL: devUrl }),
    ).toThrow();
  });
});
