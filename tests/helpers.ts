import { randomInt, randomUUID } from "node:crypto";
import { getAuth } from "@/server/auth";
import { handleAuthRequest } from "@/server/http/auth-handler";
import type { Role } from "@/server/auth/roles";
import { getPool } from "@/server/db/client";

export const password = "a-long-test-password";

// A barber only gets in with an active barber record, so one is created with the user
export async function createUser(role: Role, { password: secret = password } = {}) {
  const context = await getAuth().$context;
  const email = `${role}-${randomUUID()}@example.test`;
  const user = await context.internalAdapter.createUser(
    { email, name: role, emailVerified: true, role },
    { method: "admin" },
  );
  await context.internalAdapter.linkAccount({
    userId: user.id,
    providerId: "credential",
    accountId: user.id,
    password: await context.password.hash(secret),
  });
  let barberId = "";
  if (role === "barber") {
    const { rows } = await getPool().query(
      "insert into barber (name, user_id) values ($1::text, $2::uuid) returning id",
      [`Barbeiro de teste ${randomUUID()}`, user.id],
    );
    barberId = rows[0].id;
  }
  return { id: user.id, email, barberId };
}

// Each request comes from another IP, so the attempt limit does not mix the tests. Random,
// because the counters stay in the database from one test file to the next
const anyIp = () => `198.18.${randomInt(256)}.${randomInt(1, 255)}`;

export function post(path: string, body: unknown, { cookie = "", ip = "" } = {}) {
  return handleAuthRequest(
    getAuth,
    new Request(`http://localhost:3000/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "x-forwarded-for": ip || anyIp(),
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

export async function signIn(email: string, secret = password) {
  const response = await post("/sign-in/email", { email, password: secret });
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  return { response, cookie };
}
