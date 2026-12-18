import { getAuth } from "@/server/auth";
import { createAdmin } from "@/server/auth/create-admin";
import { getPool } from "@/server/db/client";
import { describeError } from "@/server/log";

async function main() {
  const result = await createAdmin(getAuth(), process.env);
  console.log(result === "created" ? "Admin created." : "Admin already exists.");
  await getPool().end();
}

main().catch((error) => {
  // A database error message would show the e-mail: print only its name and code
  const isQueryError = error instanceof Error && error.message.startsWith("Failed query");
  console.error(isQueryError ? describeError(error) : error.message);
  process.exit(1);
});
