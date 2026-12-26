// R31: the entry without a password, as an endpoint of Better Auth. So the cookie, the check of
// the origin and the limit of attempts are the ones of the library.
import type { BetterAuthPlugin } from "better-auth";
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  formCsrfMiddleware,
  getSessionFromCtx,
} from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import { user } from "../db/schema";
import { visitCookie, visitMarker } from "../demo/visit-marker";
import { isDemoMode } from "../env";

export const demoEntryPath = "/sign-in/demo";

export function demoEntry<T extends Record<string, unknown>>(db: NodePgDatabase<T>) {
  return {
    id: "demo-entry",
    hooks: {
      before: [
        {
          // R105, before anything is read from the request: with the mode off there is no route
          matcher: (context) => context.path === demoEntryPath,
          handler: createAuthMiddleware(async () => {
            if (!isDemoMode()) throw new APIError("NOT_FOUND");
          }),
        },
      ],
    },
    endpoints: {
      signInDemo: createAuthEndpoint(
        demoEntryPath,
        {
          method: "POST",
          // The role is the only thing the browser says: never an id or an e-mail
          body: z.strictObject({ role: z.enum(["admin", "barber"]) }),
          use: [formCsrfMiddleware],
        },
        async (context) => {
          const [found] = await db
            .select({ id: user.id })
            .from(user)
            .where(and(eq(user.demo, true), eq(user.role, context.body.role)));
          if (!found) throw new APIError("NOT_FOUND"); // the example is not loaded

          const previous = await getSessionFromCtx(context, { disableRefresh: true });
          // Refused by the hook of the session for a deactivated barber (R55)
          const session = await context.context.internalAdapter.createSession(found.id);
          if (!session) throw new APIError("UNAUTHORIZED");
          // Only an access of the demo is ended. The ones of the real admin stay
          if ((previous?.user as { demo?: boolean } | undefined)?.demo) {
            await context.context.internalAdapter.deleteSession(previous!.session.token);
          }
          const signedIn = await context.context.internalAdapter.findUserById(found.id);
          await setSessionCookie(context, { session, user: signedIn! });
          context.setCookie(visitCookie, visitMarker(session.token), {
            ...context.context.authCookies.sessionToken.attributes,
            maxAge: 24 * 60 * 60,
          });
          return context.json({ success: true });
        },
      ),
    },
    rateLimit: [{ pathMatcher: (path) => path === demoEntryPath, window: 60, max: 10 }],
  } satisfies BetterAuthPlugin;
}
