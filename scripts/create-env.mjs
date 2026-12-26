// Writes .env with new secrets. Prints only the names of the variables, never the values.
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const secret = (bytes) => randomBytes(bytes).toString("base64url");
const postgresPassword = secret(24);
const database = (name) => `postgresql://sam_barber:${postgresPassword}@localhost:5432/${name}`;

const values = {
  POSTGRES_PASSWORD: postgresPassword,
  DATABASE_URL: database("sam_barber"),
  TEST_DATABASE_URL: database("sam_barber_test"),
  BETTER_AUTH_SECRET: secret(48),
  BETTER_AUTH_URL: "http://localhost:3000",
  ADMIN_EMAIL: "admin@sambarber.test",
  ADMIN_PASSWORD: secret(18),
  DEMO_MODE: "on",
  CRON_SECRET: secret(48),
};

const content = Object.entries(values)
  .map(([name, value]) => `${name}=${value}\n`)
  .join("");

try {
  // "wx" fails instead of replacing an existing file
  writeFileSync(".env", content, { flag: "wx", mode: 0o600 });
  console.log(`.env created with: ${Object.keys(values).join(", ")}`);
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.log(".env already exists: nothing was changed.");
}
