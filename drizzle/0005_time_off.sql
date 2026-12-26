CREATE TABLE "time_off" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"barber_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "time_off_order_check" CHECK (starts_at < ends_at),
	CONSTRAINT "time_off_quarter_hour_check" CHECK (starts_at = date_bin('15 minutes', starts_at, timestamptz '2000-01-01 00:00:00+00')
        and ends_at = date_bin('15 minutes', ends_at, timestamptz '2000-01-01 00:00:00+00'))
);
--> statement-breakpoint
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_barber_id_barber_id_fk" FOREIGN KEY ("barber_id") REFERENCES "public"."barber"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
-- Written by hand from here on: Drizzle has no API for exclusion constraints. btree_gist came
-- with 0003.
-- R87: two periods of time off of the same barber never overlap. '[)' leaves the end out, so one
-- may start when the other ends.
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_barber_overlap" EXCLUDE USING gist (
	"barber_id" WITH =,
	tstzrange("starts_at", "ends_at", '[)') WITH &&
);
