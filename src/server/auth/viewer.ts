import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { userState } from "./barber-gate";

// Who is looking at the agenda, or changing it. Reads and changes of appointments ask for this and
// filter by it (R12, R15). The user is for the record of who did it
// demo: the visitor of the public demo (R106), only known for the signed-in request
export type Viewer = { userId: string; demo?: true } & (
  { role: "admin" } | { role: "barber"; barberId: string }
);

// The only way to make a Viewer: from the id of the signed-in user, never from the request. The
// role and the barber come from the database, so nothing typed in the address can change them.
// It repeats the conditions of checkAccess on purpose: null means "sees nothing"
export async function findViewer<T extends Record<string, unknown>>(
  db: NodePgDatabase<T>,
  userId: string,
): Promise<Viewer | null> {
  const state = await userState(db, userId);
  if (!state || state.mustChangePassword !== false) return null; // R54
  if (state.role === "admin") return { role: "admin", userId };
  if (state.role === "barber" && state.barberId && state.barberActive === true) {
    return { role: "barber", userId, barberId: state.barberId };
  }
  return null;
}
