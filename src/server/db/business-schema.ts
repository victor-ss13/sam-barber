// Tables of the business. schema.ts is only for Better Auth, whose generator replaces that file.
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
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

// The states of DOMAIN.md, section 4
export const appointmentStatuses = [
  "scheduled",
  "canceled_by_customer",
  "canceled_by_shop",
  "completed",
  "no_show",
] as const;
export type AppointmentStatus = (typeof appointmentStatuses)[number];

// Text for a CHECK. Only for the constants of this file: the values are not escaped
const oneOf = (column: string, values: readonly string[]) =>
  sql.raw(`${column} in (${values.map((value) => `'${value}'`).join(", ")})`);

// R97 to R104: the optional account of a customer. It is not a user, and never reaches the internal
// area (R44)
export const customerAccount = pgTable(
  "customer_account",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    phone: text("phone").notNull(), // only digits, with the area code
    email: text("email"),
    emailConfirmedAt: timestamp("email_confirmed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    unique("customer_account_phone_unique").on(table.phone),
    // R102: only a confirmed e-mail belongs to one account. The others reserve nothing
    uniqueIndex("customer_account_confirmed_email_unique")
      .on(sql`lower(${table.email})`)
      .where(sql`email_confirmed_at is not null`),
    check("customer_account_first_name_check", sql`first_name <> '' and first_name !~ '^\\s|\\s$'`),
    check("customer_account_last_name_check", sql`last_name <> '' and last_name !~ '^\\s|\\s$'`),
    check("customer_account_phone_check", sql`phone ~ '^[0-9]{11}$'`),
    check("customer_account_email_check", sql`email <> ''`),
    check("customer_account_confirmed_check", sql`email_confirmed_at is null or email is not null`),
  ],
);

// R5 is enforced by "appointment_barber_overlap", an exclusion constraint that Drizzle cannot
// describe. It was written by hand in drizzle/0003_appointments.sql, and db:generate does not
// see it: a migration that recreates this table must bring it back.
export const appointment = pgTable(
  "appointment",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    barberId: uuid("barber_id")
      .notNull()
      .references(() => barber.id, { onDelete: "restrict" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => service.id, { onDelete: "restrict" }),
    // R98. Deleting the account leaves the appointment as it was booked (R103)
    customerAccountId: uuid("customer_account_id").references(() => customerAccount.id, {
      onDelete: "set null",
    }),
    // R25: copies from the moment of the booking. The duration is ends_at - starts_at
    serviceName: text("service_name").notNull(),
    priceCents: integer("price_cents").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    status: text("status").$type<AppointmentStatus>().default("scheduled").notNull(),
    customerFirstName: text("customer_first_name").notNull(),
    customerLastName: text("customer_last_name").notNull(),
    customerPhone: text("customer_phone").notNull(), // only digits, with the area code
    customerEmail: text("customer_email"),
    // SHA-256 in hexadecimal. The code of the link itself is never stored
    cancelTokenHash: text("cancel_token_hash").notNull(),
    // R18 and R78: internal, and it may have personal data. It never goes to the customer
    cancelReason: text("cancel_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("appointment_cancel_token_hash_unique").on(table.cancelTokenHash),
    index("appointment_barber_id_starts_at_idx").on(table.barberId, table.startsAt),
    index("appointment_service_id_idx").on(table.serviceId),
    index("appointment_customer_phone_idx").on(table.customerPhone),
    // The history of an account, in the order of its pages
    index("appointment_customer_account_id_idx").on(
      table.customerAccountId,
      table.startsAt,
      table.id,
    ),
    check("appointment_status_check", oneOf("status", appointmentStatuses)),
    check("appointment_order_check", sql`starts_at < ends_at`),
    // R24. date_bin, because the minute given by extract() depends on the zone of the connection
    check(
      "appointment_quarter_hour_check",
      sql`starts_at = date_bin('15 minutes', starts_at, timestamptz '2000-01-01 00:00:00+00')`,
    ),
    // R50 and R56. It also refuses an end at "infinity"
    check(
      "appointment_duration_check",
      sql`ends_at - starts_at <= interval '8 hours' and ends_at = date_bin('15 minutes', ends_at, timestamptz '2000-01-01 00:00:00+00')`,
    ),
    check("appointment_price_check", sql`price_cents >= 0`),
    check(
      "appointment_first_name_check",
      sql`customer_first_name <> '' and customer_first_name !~ '^\\s|\\s$'`,
    ),
    check(
      "appointment_last_name_check",
      sql`customer_last_name <> '' and customer_last_name !~ '^\\s|\\s$'`,
    ),
    check("appointment_phone_check", sql`customer_phone ~ '^[0-9]{11}$'`),
    // Without an e-mail the column is null, never an empty text
    check("appointment_email_check", sql`customer_email <> ''`),
    // Also refuses the code itself, if it is ever sent here by mistake
    check("appointment_token_hash_check", sql`cancel_token_hash ~ '^[0-9a-f]{64}$'`),
    // R10 and R17: a reason if, and only if, the shop canceled
    check(
      "appointment_cancel_reason_status_check",
      sql`(status = 'canceled_by_shop') = (cancel_reason is not null)`,
    ),
    // R78. "^" and "$" are the limits of the whole text, not of each line
    check(
      "appointment_cancel_reason_text_check",
      sql`char_length(cancel_reason) between 1 and 500 and cancel_reason !~ '^\\s|\\s$'`,
    ),
  ],
);

// Every change of state, with who caused it. Rows are only added
export const appointmentEvent = pgTable(
  "appointment_event",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    appointmentId: uuid("appointment_id")
      .notNull()
      .references(() => appointment.id, { onDelete: "restrict" }),
    fromStatus: text("from_status").$type<AppointmentStatus>(), // empty on creation
    toStatus: text("to_status").$type<AppointmentStatus>().notNull(),
    actor: text("actor").$type<"customer" | "barber" | "admin" | "system">().notNull(),
    // Empty for a customer without an account and for the system
    userId: uuid("user_id").references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("appointment_event_appointment_id_idx").on(table.appointmentId),
    index("appointment_event_user_id_idx").on(table.userId),
    check("appointment_event_from_status_check", oneOf("from_status", appointmentStatuses)),
    check("appointment_event_to_status_check", oneOf("to_status", appointmentStatuses)),
    check(
      "appointment_event_actor_check",
      oneOf("actor", ["customer", "barber", "admin", "system"]),
    ),
  ],
);

// The text of the message is not stored: it would bring the link into the database
export const notification = pgTable(
  "notification",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    appointmentId: uuid("appointment_id")
      .notNull()
      .references(() => appointment.id, { onDelete: "restrict" }),
    channel: text("channel").$type<"whatsapp" | "email">().notNull(),
    kind: text("kind").$type<"booked" | "canceled">().notNull(),
    status: text("status").$type<"simulated" | "sent" | "failed">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    // One notice of each kind per channel. It also indexes appointment_id
    unique("notification_appointment_channel_kind_unique").on(
      table.appointmentId,
      table.channel,
      table.kind,
    ),
    check("notification_channel_check", oneOf("channel", ["whatsapp", "email"])),
    check("notification_kind_check", oneOf("kind", ["booked", "canceled"])),
    check("notification_status_check", oneOf("status", ["simulated", "sent", "failed"])),
  ],
);

// R85 to R89. Whole days are stored from midnight to midnight of São Paulo. R87 is enforced by
// "time_off_barber_overlap", an exclusion constraint written by hand in drizzle/0005_time_off.sql,
// which db:generate does not see: a migration that recreates this table must bring it back.
export const timeOff = pgTable(
  "time_off",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    barberId: uuid("barber_id")
      .notNull()
      .references(() => barber.id, { onDelete: "restrict" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  () => [
    check("time_off_order_check", sql`starts_at < ends_at`),
    check(
      "time_off_quarter_hour_check",
      sql`starts_at = date_bin('15 minutes', starts_at, timestamptz '2000-01-01 00:00:00+00')
        and ends_at = date_bin('15 minutes', ends_at, timestamptz '2000-01-01 00:00:00+00')`,
    ),
  ],
);

// R37, R38 and R93: the codes asked by a contact. Only the last one is valid
export const verificationCode = pgTable(
  "verification_code",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    contact: text("contact").notNull(), // the phone; the e-mail too, when it exists (R47)
    // HMAC of the code with the contact. With six digits, a plain hash would be reversed at once
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (table) => [
    index("verification_code_contact_created_at_idx").on(table.contact, table.createdAt),
    check("verification_code_contact_check", sql`contact <> ''`),
    check("verification_code_hash_check", sql`code_hash ~ '^[0-9a-f]{64}$'`),
    check("verification_code_attempts_check", sql`attempts between 0 and 5`),
    check("verification_code_order_check", sql`created_at < expires_at`),
  ],
);

// Who entered with a code. It is not a user. Either a phone, for 30 minutes (R40, R95), or an
// account, for 30 days (R97): the check demands exactly one
export const customerAccess = pgTable(
  "customer_access",
  {
    id: uuid("id")
      .default(sql`pg_catalog.gen_random_uuid()`)
      .primaryKey(),
    phone: text("phone"),
    accountId: uuid("account_id").references(() => customerAccount.id, { onDelete: "cascade" }),
    // SHA-256 of the value of the cookie, which is never stored
    tokenHash: text("token_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    unique("customer_access_token_hash_unique").on(table.tokenHash),
    index("customer_access_account_id_idx").on(table.accountId),
    check("customer_access_phone_check", sql`phone ~ '^[0-9]{11}$'`),
    check("customer_access_subject_check", sql`num_nonnulls(phone, account_id) = 1`),
    check("customer_access_token_hash_check", sql`token_hash ~ '^[0-9a-f]{64}$'`),
    check("customer_access_order_check", sql`created_at < expires_at`),
  ],
);

// R112: at most one row. It only exists in a database prepared for the demo by a person
export const demoState = pgTable(
  "demo_state",
  {
    id: boolean("id").default(true).primaryKey(),
    preparedAt: timestamp("prepared_at", { withTimezone: true }).notNull(),
    resetAt: timestamp("reset_at", { withTimezone: true }), // the last cleaning
  },
  () => [check("demo_state_single_check", sql`id`)],
);

export const usageKinds = ["booking", "staff_booking", "code"] as const;
export type UsageKind = (typeof usageKinds)[number];

// R108: how many times a visitor did something on a day of São Paulo. R111: "visitor" is an HMAC
// of the address, never the address
export const visitorUsage = pgTable(
  "visitor_usage",
  {
    visitor: text("visitor").notNull(),
    kind: text("kind").$type<UsageKind>().notNull(),
    day: date("day").notNull(),
    count: integer("count").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.visitor, table.kind, table.day] }),
    check("visitor_usage_visitor_check", sql`visitor ~ '^[0-9a-f]{64}$'`),
    check("visitor_usage_kind_check", oneOf("kind", usageKinds)),
    check("visitor_usage_count_check", sql`count > 0`),
  ],
);
