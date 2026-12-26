import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { demoSessionMinutes } from "../demo/users";
import { isDemoMode } from "../env";
import { isBlockedBarber } from "./barber-gate";
import type { Auth } from "./create-auth";
import { roles, staffRoles, type Role } from "./roles";

export type Access =
  // "demoEnded": it was a visitor of the demo, whose access is over
  | { status: "anonymous"; demoEnded?: true }
  | { status: "forbidden" }
  | { status: "password_change_required"; role: Role; userId: string; demo?: true }
  | { status: "granted"; role: Role; userId: string; demo?: true };

// The internal area only (admin and barber). The order of the checks matters
export async function checkAccess<T extends Record<string, unknown>>(
  auth: Auth,
  db: NodePgDatabase<T>,
  headers: Headers,
  allowed: readonly Role[],
  now = new Date(),
): Promise<Access> {
  // No cookie cache is configured: session and user come from the database each time
  const session = await auth.api.getSession({ headers });
  if (!session) return { status: "anonymous" };

  // R105 and R106. Counted from the creation: the library renews the deadline of the session
  // by itself, and would keep a visitor for days
  const demo = session.user.demo !== false;
  if (demo) {
    const age = now.getTime() - session.session.createdAt.getTime();
    if (!isDemoMode() || age >= demoSessionMinutes * 60_000) {
      return { status: "anonymous", demoEnded: true };
    }
  }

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
  const access = { status: "granted", role, userId: session.user.id } as const;
  return demo ? { ...access, demo } : access;
}
