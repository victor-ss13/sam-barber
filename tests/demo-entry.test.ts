// The entry of the public demo (R31, R105, R106), against a real database
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { getAuth, hashPassword } from "@/server/auth";
import { checkAccess } from "@/server/auth/access";
import { createAdmin } from "@/server/auth/create-admin";
import { getDb, getPool } from "@/server/db/client";
import { demoUsers } from "@/server/demo/users";
import { handleAuthRequest } from "@/server/http/auth-handler";
import { changeBarberEmail, newProvisionalPassword } from "@/server/staff/barber-access";
import { findBarber } from "@/server/staff/barbers";
import { createDemoUsers, removeDemoUsers } from "./demo-helpers";
import { createUser, password, post, signIn } from "./helpers";

let caio = "";
beforeEach(async () => {
  vi.stubEnv("DEMO_MODE", "on");
  caio = await createDemoUsers();
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await removeDemoUsers();
  await getPool().query("delete from barber where id = $1", [caio]);
});
afterAll(() => getPool().end());

const sql = (text: string, values: unknown[] = []) => getPool().query(text, values);
const sessionsOf = async (userId: string) =>
  (await sql("select count(*)::int as n from session where user_id = $1", [userId])).rows[0]
    .n as number;
const demoSessions = async () =>
  (await sessionsOf(demoUsers.admin.id)) + (await sessionsOf(demoUsers.barber.id));
const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

async function enter(body: unknown, options: { cookie?: string; ip?: string } = {}) {
  const response = await post("/sign-in/demo", body, options);
  return { response, cookie: cookieOf(response) };
}
const access = (cookie: string, now?: Date) =>
  checkAccess(getAuth(), getDb(), new Headers({ cookie }), ["admin", "barber"], now);
const createdAt = async (userId: string) =>
  (await sql("select created_at from session where user_id = $1", [userId])).rows[0]
    .created_at as Date;

describe("R31: the two buttons enter without a password", () => {
  test.each(["admin", "barber"] as const)("R31: enters as %s of the demo", async (role) => {
    const { response, cookie } = await enter({ role });

    expect(response.status).toBe(200);
    expect(await access(cookie)).toEqual({
      status: "granted",
      role,
      userId: demoUsers[role].id,
      demo: true,
    });
    // R111
    const { rows } = await sql("select ip_address, user_agent from session where user_id = $1", [
      demoUsers[role].id,
    ]);
    expect(rows).toEqual([{ ip_address: null, user_agent: null }]);
  });

  test.each([
    ["an invented role", { role: "owner" }],
    ["no role", {}],
    ["a customer", { role: "customer" }],
    ["a list", { role: ["admin"] }],
    ["an object", { role: { $ne: "" } }],
    ["a user id", { role: "admin", userId: demoUsers.admin.id }],
    ["an e-mail", { role: "admin", email: "admin@example.test" }],
    ["nothing at all", null],
  ])("R31: refuses %s", async (_case, body) => {
    const { response } = await enter(body);

    expect(response.status).toBe(400);
    expect(await demoSessions()).toBe(0);
  });

  test("R31: refuses a request of another site", async () => {
    const response = await handleAuthRequest(
      getAuth,
      new Request("http://localhost:3000/api/auth/sign-in/demo", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://other.example",
          "sec-fetch-site": "cross-site",
          "sec-fetch-mode": "cors",
          "x-forwarded-for": "203.0.113.40",
        },
        body: JSON.stringify({ role: "admin" }),
      }),
    );

    expect(response.status).toBe(403);
    expect(await demoSessions()).toBe(0);
  });

  test("R31: only POST", async () => {
    const response = await handleAuthRequest(
      getAuth,
      new Request("http://localhost:3000/api/auth/sign-in/demo?role=admin"),
    );

    expect(response.status).toBe(404);
  });

  test("R31: ten entries a minute from one address", async () => {
    const statuses = [];
    for (let i = 0; i < 11; i++) {
      statuses.push((await enter({ role: "admin" }, { ip: "203.0.113.50" })).response.status);
    }

    expect(statuses).toEqual([...Array(10).fill(200), 429]);
    expect((await enter({ role: "admin" }, { ip: "203.0.113.51" })).response.status).toBe(200);
  });

  test("R31: without the demo user in the database, a treated answer", async () => {
    // A real admin exists: the role alone must never choose it
    const real = await createUser("admin");
    await sql('delete from "user" where id = $1', [demoUsers.admin.id]);

    const { response } = await enter({ role: "admin" });

    expect(response.status).toBe(404);
    expect(await sessionsOf(real.id)).toBe(0);
  });

  test("R55: a deactivated demo barber does not get in", async () => {
    await sql("update barber set active = false where id = $1", [caio]);

    const { response } = await enter({ role: "barber" });

    expect(response.status).toBe(401);
    expect(await demoSessions()).toBe(0);
  });
});

describe("R105: the demo off", () => {
  test("R105: there is no entry", async () => {
    vi.stubEnv("DEMO_MODE", undefined);

    for (const body of [{ role: "admin" }, { role: "owner" }, null]) {
      expect((await enter(body)).response.status).toBe(404);
    }
    expect(await demoSessions()).toBe(0);
  });

  test("R105: who got in by it loses the access at once, and a real one does not", async () => {
    const { cookie } = await enter({ role: "admin" });
    const real = await createUser("admin");
    const { cookie: realCookie } = await signIn(real.email);
    expect((await access(cookie)).status).toBe("granted");

    vi.stubEnv("DEMO_MODE", undefined);

    expect(await access(cookie)).toEqual({ status: "anonymous", demoEnded: true });
    expect(await access(realCookie)).toEqual({ status: "granted", role: "admin", userId: real.id });
  });
});

describe("R106: two hours, without renewing", () => {
  const minutes = (from: Date, count: number, extraMs = 0) =>
    new Date(from.getTime() + count * 60_000 + extraMs);

  test("R106: until one second before, and not at two hours, also in constant use", async () => {
    const { cookie } = await enter({ role: "admin" });
    const start = await createdAt(demoUsers.admin.id);

    for (const after of [1, 30, 90]) {
      expect((await access(cookie, minutes(start, after))).status).toBe("granted");
    }
    expect((await access(cookie, minutes(start, 120, -1000))).status).toBe("granted");
    expect(await access(cookie, minutes(start, 120))).toEqual({
      status: "anonymous",
      demoEnded: true,
    });
  });

  test("R106: the age counts, not the deadline that the library renews", async () => {
    const { cookie } = await enter({ role: "admin" });
    await sql(
      `update session set created_at = now() - interval '121 minutes',
         expires_at = now() + interval '7 days' where user_id = $1`,
      [demoUsers.admin.id],
    );

    expect((await access(cookie)).status).toBe("anonymous");
    expect((await access(cookie)).status).toBe("anonymous");
  });

  test("R106: a real admin is not limited to two hours", async () => {
    const real = await createUser("admin");
    const { cookie } = await signIn(real.email);
    await sql("update session set created_at = now() - interval '3 hours' where user_id = $1", [
      real.id,
    ]);

    expect((await access(cookie)).status).toBe("granted");
  });

  test("R106: choosing the other role ends the access before, and only that one", async () => {
    const real = await createUser("admin");
    const { cookie: elsewhere } = await signIn(real.email);
    const first = await enter({ role: "admin" });
    const second = await enter({ role: "barber" }, { cookie: first.cookie });

    expect(second.response.status).toBe(200);
    expect((await access(first.cookie)).status).toBe("anonymous");
    expect((await access(second.cookie)).status).toBe("granted");

    // The real admin who tries the demo keeps the other device
    await enter({ role: "admin" }, { cookie: elsewhere });
    expect((await access(elsewhere)).status).toBe("granted");
    expect(await sessionsOf(real.id)).toBe(1);
  });
});

describe("R106: a user of the demo has no password", () => {
  // As if one had been given to it by mistake
  const giveCredential = async (userId: string) =>
    sql(
      `insert into account (user_id, account_id, provider_id, password, updated_at)
       values ($1::uuid, $1::text, 'credential', $2, now())`,
      [userId, await hashPassword(password)],
    );

  test("R106: does not get in by e-mail and password, even with a credential", async () => {
    await giveCredential(demoUsers.admin.id);

    const { response } = await signIn(demoUsers.admin.email);

    expect(response.status).toBe(401);
    expect(await demoSessions()).toBe(0);
  });

  test("R106: does not change the password", async () => {
    await giveCredential(demoUsers.admin.id);
    const { cookie } = await enter({ role: "admin" });

    const response = await post(
      "/change-password",
      { currentPassword: password, newPassword: `${password}-new` },
      { cookie },
    );

    expect(response.status).toBe(403);
  });

  test("R106: a real admin gives it neither password nor another address", async () => {
    await giveCredential(demoUsers.barber.id);
    const before = (
      await sql("select password from account where user_id = $1", [demoUsers.barber.id])
    ).rows;

    expect(await newProvisionalPassword(getDb(), hashPassword, caio)).toEqual({
      status: "no_access",
    });
    expect(await changeBarberEmail(getDb(), caio, "outro@example.com")).toEqual({
      status: "no_access",
    });

    const after = (
      await sql("select password from account where user_id = $1", [demoUsers.barber.id])
    ).rows;
    expect(after).toEqual(before);
    expect(await findBarber(getDb(), caio)).toMatchObject({ access: "demo", email: null });
  });

  test("R106: db:create-admin refuses the e-mail of the demo", async () => {
    await expect(
      createAdmin(getAuth(), {
        ADMIN_EMAIL: demoUsers.admin.email,
        ADMIN_PASSWORD: password,
      }),
    ).rejects.toThrow("demo");
  });
});
