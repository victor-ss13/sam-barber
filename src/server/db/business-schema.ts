// Tables of the business. schema.ts is only for Better Auth, whose generator replaces that file.
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const service = pgTable(
  "service",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    name: text("name").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    priceCents: integer("price_cents").notNull(),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    // R49: also among the deactivated ones, so the index has no condition
    uniqueIndex("service_name_unique").on(sql`lower(${table.name})`),
    // \s also covers tabs and line breaks, which btrim() would leave
    check("service_name_trimmed_check", sql`name <> '' and name !~ '^\\s|\\s$'`),
    // R50
    check("service_duration_check", sql`duration_minutes > 0 and duration_minutes % 15 = 0`),
    check("service_price_check", sql`price_cents >= 0`),
  ],
);
