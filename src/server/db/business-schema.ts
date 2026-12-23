// Tables of the business. schema.ts is only for Better Auth, whose generator replaces that file.
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  pgTable,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./schema";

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
    // R50 and R56: multiple of 15, at most 8 hours
    check(
      "service_duration_check",
      sql`duration_minutes > 0 and duration_minutes <= 480 and duration_minutes % 15 = 0`,
    ),
    check("service_price_check", sql`price_cents >= 0`),
  ],
);

export const barber = pgTable(
  "barber",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    // Empty while the barber has no access (R54). Restrict: a user never takes a barber with it
    userId: uuid("user_id").references(() => user.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    // One access per user. Several barbers without access are allowed (nulls are distinct)
    unique("barber_user_id_unique").on(table.userId),
    // R53
    uniqueIndex("barber_name_unique").on(sql`lower(${table.name})`),
    check("barber_name_trimmed_check", sql`name <> '' and name !~ '^\\s|\\s$'`),
  ],
);

// R52: the weekly schedule. Wall clock time in São Paulo (R29), so "time" without time zone
export const workingHours = pgTable(
  "working_hours",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    barberId: uuid("barber_id")
      .notNull()
      .references(() => barber.id, { onDelete: "restrict" }),
    // 0 = Sunday to 6 = Saturday, as in Postgres and JavaScript
    weekday: integer("weekday").notNull(),
    position: integer("position").notNull(),
    startsAt: time("starts_at").notNull(),
    endsAt: time("ends_at").notNull(),
  },
  (table) => [
    // With the check on position, at most 2 periods a day. It also indexes barber_id.
    // That the two periods do not overlap is checked by the server, under a row lock
    unique("working_hours_barber_weekday_position_unique").on(
      table.barberId,
      table.weekday,
      table.position,
    ),
    check("working_hours_weekday_check", sql`weekday between 0 and 6`),
    check("working_hours_position_check", sql`position in (1, 2)`),
    check("working_hours_order_check", sql`starts_at < ends_at`),
    // R24: quarter hours, without seconds
    check(
      "working_hours_quarter_hour_check",
      sql`extract(minute from starts_at)::int % 15 = 0 and extract(second from starts_at) = 0
        and extract(minute from ends_at)::int % 15 = 0 and extract(second from ends_at) = 0`,
    ),
  ],
);
