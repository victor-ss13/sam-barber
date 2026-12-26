import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, test } from "vitest";
import { getAuth } from "@/server/auth";
import { createAdmin } from "@/server/auth/create-admin";
import { getPool } from "@/server/db/client";
import { createUser, password, post, signIn } from "./helpers";
import { handleAuthRequest } from "@/server/http/auth-handler";

afterAll(() => getPool().end());

async function count(sql: string, values: unknown[] = []) {
  const { rows } = await getPool().query(`select count(*)::int as total from ${sql}`, values);
  return rows[0].total as number;
}

describe("sign in", () => {
  test("with the right password creates a session", async () => {
    const user = await createUser("admin");

    const { response, cookie } = await signIn(user.email);

    expect(response.status).toBe(200);
    expect(cookie).toContain("session_token");
    expect(await count("session where user_id = $1", [user.id])).toBe(1);
  });

  test("answers a wrong password and an unknown e-mail the same way", async () => {
    const user = await createUser("admin");

    const wrong = await post("/sign-in/email", { email: user.email, password: "not-the-password" });
    const unknown = await post("/sign-in/email", {
      email: `${randomUUID()}@example.test`,
      password: "not-the-password",
    });

    const read = async (response: Response) => {
      const { error } = await response.json();
      return { status: response.status, code: error.code, message: error.message };
    };
    expect(wrong.status).toBe(401);
    expect(await read(wrong)).toEqual(await read(unknown));
  });

  test("is blocked on the fourth attempt in a row from one address", async () => {
    const attempt = () =>
      post(
        "/sign-in/email",
        { email: "nobody@example.test", password: "not-the-password" },
        { ip: "198.51.100.7" },
      );

    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await attempt()).status);

    expect(statuses).toEqual([401, 401, 401, 429]);
  });
});

test("signing up through the API is refused", async () => {
  const before = await count('"user"');

  const body = {
    name: "Intruder",
    email: "intruder@example.test",
    password: "a-long-test-password",
    role: "admin",
  };

  // Closed twice: the route is not exposed, and the library has sign-up disabled
  expect((await post("/sign-up/email", body)).status).toBe(404);
  const library = await getAuth().handler(
    new Request("http://localhost:3000/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3000" },
      body: JSON.stringify(body),
    }),
  );
  expect(library.status).toBe(400);
  expect(await count('"user"')).toBe(before);
});

test("signing out deletes the session in the database", async () => {
  const user = await createUser("barber");
  const { cookie } = await signIn(user.email);

  const response = await post("/sign-out", {}, { cookie });

  expect(response.status).toBe(200);
  expect(await count("session where user_id = $1", [user.id])).toBe(0);
  // The old cookie, sent again, opens nothing
  expect(await getAuth().api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
});

test("the database refuses a role that is not in the list", async () => {
  const user = await createUser("customer");

  await expect(
    getPool().query(`update "user" set role = 'owner' where id = $1`, [user.id]),
  ).rejects.toMatchObject({ code: "23514", constraint: "user_role_check" });
});

test("creating the admin twice does not create two", async () => {
  const source = {
    ADMIN_EMAIL: "Boss@example.test",
    ADMIN_PASSWORD: "a-long-test-password",
  };

  expect(await createAdmin(getAuth(), source)).toBe("created");
  expect(await createAdmin(getAuth(), source)).toBe("exists");

  expect(await count(`"user" where email = 'boss@example.test' and role = 'admin'`)).toBe(1);
  expect((await signIn("boss@example.test")).response.status).toBe(200);
});

test("the database refuses a second account with the same provider and account id", async () => {
  const user = await createUser("customer");

  await expect(
    getPool().query(
      `insert into account (account_id, provider_id, user_id, updated_at)
       values ($1::text, 'credential', $1::uuid, now())`,
      [user.id],
    ),
  ).rejects.toMatchObject({ code: "23505", constraint: "account_provider_id_account_id_unique" });
});

describe("R111: where a session came from", () => {
  const signIn = (email: string, ip: string) =>
    handleAuthRequest(
      getAuth,
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          "user-agent": "Navegador de teste",
          "x-forwarded-for": ip,
        },
        body: JSON.stringify({ email, password }),
      }),
    );

  test("R111: a new session has neither address nor browser", async () => {
    const { id, email } = await createUser("admin");

    expect((await signIn(email, "203.0.113.20")).status).toBe(200);

    const { rows } = await getPool().query(
      "select ip_address, user_agent from session where user_id = $1",
      [id],
    );
    expect(rows).toEqual([{ ip_address: null, user_agent: null }]);
  });

  test("R111: the limit of attempts still tells two addresses apart", async () => {
    const attempt = async (ip: string) =>
      (await post("/sign-in/email", { email: "none@example.test", password }, { ip })).status;

    for (let i = 0; i < 3; i++) await attempt("203.0.113.31");

    expect(await attempt("203.0.113.31")).toBe(429);
    expect(await attempt("203.0.113.32")).toBe(401);
  });
});
