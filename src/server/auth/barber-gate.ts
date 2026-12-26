import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { barber } from "../db/business-schema";
import { user } from "../db/schema";

// Read from the database on every call, so that a deactivation counts at once (R55)
export async function userState<T extends Record<string, unknown>>(
  db: NodePgDatabase<T>,
  userId: string,
) {
  const [row] = await db
    .select({
      role: user.role,
      demo: user.demo,
      mustChangePassword: user.mustChangePassword,
      barberId: barber.id,
      barberActive: barber.active,
    })
    .from(user)
    .leftJoin(barber, eq(barber.userId, user.id))
    .where(eq(user.id, userId));
  return row;
}

// A user with role "barber" needs an active barber record. Without one: no (fail closed)
export async function isBlockedBarber<T extends Record<string, unknown>>(
  db: NodePgDatabase<T>,
  userId: string,
) {
  const state = await userState(db, userId);
  return !state || (state.role === "barber" && state.barberActive !== true);
}
