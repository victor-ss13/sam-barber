// Only for the schema generator of Better Auth. It never connects to a database.
//   npx auth@1.7.30 generate --config scripts/auth-schema.config.ts --output src/server/db/schema.ts
// The output replaces schema.ts. Afterwards restore by hand: withTimezone on every timestamp,
// the CHECKs on "role" and "demo", and the unique (provider_id, account_id) of "account".
import { drizzle } from "drizzle-orm/node-postgres";
import { createAuth } from "../src/server/auth/create-auth";

export const auth = createAuth({
  db: drizzle.mock(),
  secret: "only-to-generate-the-schema-not-a-secret",
  baseURL: "http://localhost:3000",
});
