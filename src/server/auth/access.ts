import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { isBlockedBarber } from "./barber-gate";
import type { Auth } from "./create-auth";
import { roles, staffRoles, type Role } from "./roles";

export type Access =
  | { status: "anonymous" }
  | { status: "forbidden" }
  | { status: "password_change_required"; role: Role; userId: string }
  | { status: "granted"; role: Role; userId: string };

// The internal area only (admin and barber). The order of the checks matters
export async function checkAccess<T extends Record<string, unknown>>(
  auth: Auth,
  db: NodePgDatabase<T>,
  headers: Headers,
  allowed: readonly Role[],
): Promise<Access> {
  // No cookie cache is configured: session and user come from the database each time
  const session = await auth.api.getSession({ headers });
  if (!session) return { status: "anonymous" };

  // R44. An unknown value is denied
  const role = roles.find((candidate) => candidate === session.user.role);
  if (!role || !staffRoles.includes(role)) return { status: "forbidden" };

  // R55: a barber needs an active barber record, checked on every request
  if (await isBlockedBarber(db, session.user.id)) return { status: "forbidden" };

  // R54, before the role of the page: a provisional password leads to the change from
  // everywhere. Anything but a clear "false" counts as provisional
  if (session.user.mustChangePassword !== false) {
    return { status: "password_change_required", role, userId: session.user.id };
  }

  if (!allowed.includes(role)) return { status: "forbidden" };
  return { status: "granted", role, userId: session.user.id };
}
