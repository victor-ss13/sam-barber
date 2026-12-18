import { defineConfig } from "drizzle-kit";

// Only used by db:generate, which compares the schema with the files: no database needed
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
});
