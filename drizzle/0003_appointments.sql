CREATE TABLE "appointment" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"barber_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"service_name" text NOT NULL,
	"price_cents" integer NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"customer_first_name" text NOT NULL,
	"customer_last_name" text NOT NULL,
	"customer_phone" text NOT NULL,
	"customer_email" text,
	"cancel_token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointment_cancel_token_hash_unique" UNIQUE("cancel_token_hash"),
	CONSTRAINT "appointment_status_check" CHECK (status in ('scheduled', 'canceled_by_customer', 'canceled_by_shop', 'completed', 'no_show')),
	CONSTRAINT "appointment_order_check" CHECK (starts_at < ends_at),
	CONSTRAINT "appointment_quarter_hour_check" CHECK (starts_at = date_bin('15 minutes', starts_at, timestamptz '2000-01-01 00:00:00+00')),
	CONSTRAINT "appointment_duration_check" CHECK (ends_at - starts_at <= interval '8 hours' and ends_at = date_bin('15 minutes', ends_at, timestamptz '2000-01-01 00:00:00+00')),
	CONSTRAINT "appointment_price_check" CHECK (price_cents >= 0),
	CONSTRAINT "appointment_first_name_check" CHECK (customer_first_name <> '' and customer_first_name !~ '^\s|\s$'),
	CONSTRAINT "appointment_last_name_check" CHECK (customer_last_name <> '' and customer_last_name !~ '^\s|\s$'),
	CONSTRAINT "appointment_phone_check" CHECK (customer_phone ~ '^[0-9]{11}$'),
	CONSTRAINT "appointment_email_check" CHECK (customer_email <> ''),
	CONSTRAINT "appointment_token_hash_check" CHECK (cancel_token_hash ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "appointment_event" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"appointment_id" uuid NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"actor" text NOT NULL,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointment_event_from_status_check" CHECK (from_status in ('scheduled', 'canceled_by_customer', 'canceled_by_shop', 'completed', 'no_show')),
	CONSTRAINT "appointment_event_to_status_check" CHECK (to_status in ('scheduled', 'canceled_by_customer', 'canceled_by_shop', 'completed', 'no_show')),
	CONSTRAINT "appointment_event_actor_check" CHECK (actor in ('customer', 'barber', 'admin', 'system'))
);
--> statement-breakpoint
CREATE TABLE "notification" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"appointment_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_appointment_channel_kind_unique" UNIQUE("appointment_id","channel","kind"),
	CONSTRAINT "notification_channel_check" CHECK (channel in ('whatsapp', 'email')),
	CONSTRAINT "notification_kind_check" CHECK (kind in ('booked', 'canceled')),
	CONSTRAINT "notification_status_check" CHECK (status in ('simulated', 'sent', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_barber_id_barber_id_fk" FOREIGN KEY ("barber_id") REFERENCES "public"."barber"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_service_id_service_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."service"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_event" ADD CONSTRAINT "appointment_event_appointment_id_appointment_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointment"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointment_event" ADD CONSTRAINT "appointment_event_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_appointment_id_appointment_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointment"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointment_barber_id_starts_at_idx" ON "appointment" USING btree ("barber_id","starts_at");--> statement-breakpoint
CREATE INDEX "appointment_service_id_idx" ON "appointment" USING btree ("service_id");--> statement-breakpoint
CREATE INDEX "appointment_customer_phone_idx" ON "appointment" USING btree ("customer_phone");--> statement-breakpoint
CREATE INDEX "appointment_event_appointment_id_idx" ON "appointment_event" USING btree ("appointment_id");--> statement-breakpoint
CREATE INDEX "appointment_event_user_id_idx" ON "appointment_event" USING btree ("user_id");
--> statement-breakpoint
-- Written by hand from here on: Drizzle has no API for exclusion constraints.
-- btree_gist lets one GiST index compare a uuid with "=" and a range with "&&".
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
-- R5: two appointments of the same barber never overlap. '[)' leaves the end out, so one may
-- start when the other ends. Only the canceled ones free the time: a state added later blocks it.
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_barber_overlap" EXCLUDE USING gist (
	"barber_id" WITH =,
	tstzrange("starts_at", "ends_at", '[)') WITH &&
) WHERE (status not in ('canceled_by_customer', 'canceled_by_shop'));
