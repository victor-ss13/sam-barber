import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { requireRole } from "@/app/_auth/require-role";
import { staffRoles } from "@/server/auth/roles";
import { getPool } from "@/server/db/client";
import { createUser, signIn } from "./helpers";

// The two Next functions the access function depends on
const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => request.headers }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
  forbidden: () => {
    throw new Error("forbidden");
  },
}));

beforeEach(() => {
  request.headers = new Headers();
});
afterAll(() => getPool().end());

const enter = () => requireRole(staffRoles, "/equipe");

async function signInAs(role: "admin" | "barber" | "customer") {
  const { id, email } = await createUser(role);
  const { cookie } = await signIn(email);
  request.headers = new Headers({ cookie });
  return id;
}

test("without a session the staff area sends to the login", async () => {
  await expect(enter()).rejects.toThrow("redirect /equipe/entrar");
});

test("a customer is denied", async () => {
  await signInAs("customer");

  await expect(enter()).rejects.toThrow("forbidden");
});

test.each(["admin", "barber"] as const)("%s gets in", async (role) => {
  const userId = await signInAs(role);

  await expect(enter()).resolves.toEqual({ status: "granted", role, userId });
});
