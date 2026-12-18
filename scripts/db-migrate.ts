import { runMigrations } from "@/server/db/migrate";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Missing environment variables: DATABASE_URL");
  await runMigrations(url);
  console.log("Migrations applied.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
