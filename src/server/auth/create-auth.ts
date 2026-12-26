import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { describeError, log } from "../log";
import { isBlockedBarber, userState } from "./barber-gate";
import { demoEntry, demoEntryPath } from "./demo-entry";
import { minPasswordLength, passwordHooks } from "./password-rules";

type AuthConfig<TSchema extends Record<string, unknown>> = {
  db: NodePgDatabase<TSchema>;
  secret: string;
  baseURL: string;
};

export function createAuth<TSchema extends Record<string, unknown>>(config: AuthConfig<TSchema>) {
  return betterAuth({
    secret: config.secret,
    baseURL: config.baseURL,
    // The adapter reads the tables from the schema given to drizzle()
    database: drizzleAdapter(config.db, { provider: "pg" }),
    // The check of the origin is the default, except under a test runner: stated, so that the
    // tests prove what runs in production
    advanced: { database: { generateId: "uuid" }, disableOriginCheck: false },
    // Nobody signs up as staff: accounts are created by db:create-admin
    // The minimum applies to new passwords. Sign-in does not check it: older ones still work
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength },
    hooks: passwordHooks(config.db),
    databaseHooks: {
      session: {
        create: {
          // R55: a deactivated barber does not get in. The answer is the same 401 of a
          // wrong password
          before: async (session, context) => {
            if (await isBlockedBarber(config.db, session.userId)) return false;
            // R106: a user of the demo only gets in by the demo, whatever credential it had
            const state = await userState(config.db, session.userId);
            if (state?.demo && context?.path !== demoEntryPath) return false;
            // R111: the session does not keep where it came from. The limit of attempts reads
            // the address from the request, so it is not affected
            return { data: { ipAddress: null, userAgent: null } };
          },
        },
      },
    },
    user: {
      additionalFields: {
        // input: false = never accepted from a request. The default is the least access
        role: { type: "string", required: true, input: false, defaultValue: "customer" },
        // R54: set for a provisional password. Only the server turns it on and off
        mustChangePassword: { type: "boolean", required: true, input: false, defaultValue: false },
        // R106: one of the two users of the public demo
        demo: { type: "boolean", required: true, input: false, defaultValue: false },
      },
    },
    // In the database because instances do not share memory. On in development too
    rateLimit: { enabled: true, storage: "database" },
    telemetry: { enabled: false },
    plugins: [demoEntry(config.db)],
    logger: {
      // The library's messages and arguments may carry query parameters: they are dropped
      log: (level, _message, ...args) => {
        const error = args.find((arg) => arg instanceof Error);
        log(level, { result: `auth_library_${level}`, ...(error ? describeError(error) : {}) });
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
