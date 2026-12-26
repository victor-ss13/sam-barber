// Rules for changing one's own password (R54), as hooks of Better Auth. They are part of the
// library's only endpoint for it, so no caller of /change-password goes around them.
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { isBlockedBarber, userState } from "./barber-gate";
import { staffRoles, type Role } from "./roles";

export const minPasswordLength = 12;

const path = "/change-password";

export function passwordHooks<T extends Record<string, unknown>>(db: NodePgDatabase<T>) {
  return {
    before: createAuthMiddleware(async (context) => {
      if (context.path !== path) return;
      const session = await getSessionFromCtx(context);
      if (!session) return; // the endpoint itself answers 401

      // Only admin and an active barber. A customer is refused, and a user of the demo (R106)
      const state = await userState(db, session.user.id);
      const staff = staffRoles.includes(state?.role as Role);
      if (!staff || state!.demo || (await isBlockedBarber(db, session.user.id))) {
        throw new APIError("FORBIDDEN");
      }

      const { currentPassword, newPassword } = context.body ?? {};
      // NFKC is what the hash applies: two spellings of one password are one password
      if (
        typeof currentPassword === "string" &&
        typeof newPassword === "string" &&
        currentPassword.normalize("NFKC") === newPassword.normalize("NFKC")
      ) {
        throw new APIError("BAD_REQUEST", { code: "PASSWORD_UNCHANGED" });
      }
      // Not a choice of the caller: the other sessions always end
      return { context: { body: { ...context.body, revokeOtherSessions: true } } };
    }),

    after: createAuthMiddleware(async (context) => {
      if (context.path !== path || isAPIError(context.context.returned)) return;
      // The session that the endpoint has just created for whoever changed the password
      const userId = context.context.newSession?.user.id;
      // If this write fails, the flag stays on and the person changes it again: fail closed
      if (userId) {
        await context.context.internalAdapter.updateUser(userId, { mustChangePassword: false });
      }
    }),
  };
}
