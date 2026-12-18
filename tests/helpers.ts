import { randomUUID } from "node:crypto";
import { getAuth } from "@/server/auth";
import { handleAuthRequest } from "@/server/http/auth-handler";
import type { Role } from "@/server/auth/roles";

export const password = "a-long-test-password";

export async function createUser(role: Role) {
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
    password: await context.password.hash(password),
  });
  return { id: user.id, email };
}

let caller = 0;

// Each request comes from another IP, so the attempt limit does not mix the tests
export function post(path: string, body: unknown, { cookie = "", ip = "" } = {}) {
  caller += 1;
  return handleAuthRequest(
    getAuth,
    new Request(`http://localhost:3000/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "x-forwarded-for": ip || `203.0.113.${caller}`,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

export async function signIn(email: string) {
  const response = await post("/sign-in/email", { email, password });
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  return { response, cookie };
}
