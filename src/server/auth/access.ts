import type { Auth } from "./create-auth";
import { roles, type Role } from "./roles";

export type Access =
  { status: "anonymous" } | { status: "forbidden" } | { status: "granted"; role: Role };

export async function checkAccess(
  auth: Auth,
  headers: Headers,
  allowed: readonly Role[],
): Promise<Access> {
  const session = await auth.api.getSession({ headers });
  if (!session) return { status: "anonymous" };

  // An unknown value is denied
  const role = roles.find((candidate) => candidate === session.user.role);
  if (!role || !allowed.includes(role)) return { status: "forbidden" };

  return { status: "granted", role };
}
