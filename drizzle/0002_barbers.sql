CREATE TABLE "barber" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "barber_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "barber_name_trimmed_check" CHECK (name <> '' and name !~ '^\s|\s$')
);
--> statement-breakpoint
CREATE TABLE "working_hours" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"barber_id" uuid NOT NULL,
	"weekday" integer NOT NULL,
	"position" integer NOT NULL,
	"starts_at" time NOT NULL,
	"ends_at" time NOT NULL,
	CONSTRAINT "working_hours_barber_weekday_position_unique" UNIQUE("barber_id","weekday","position"),
	CONSTRAINT "working_hours_weekday_check" CHECK (weekday between 0 and 6),
	CONSTRAINT "working_hours_position_check" CHECK (position in (1, 2)),
	CONSTRAINT "working_hours_order_check" CHECK (starts_at < ends_at),
	CONSTRAINT "working_hours_quarter_hour_check" CHECK (extract(minute from starts_at)::int % 15 = 0 and extract(second from starts_at) = 0
        and extract(minute from ends_at)::int % 15 = 0 and extract(second from ends_at) = 0)
);
--> statement-breakpoint
ALTER TABLE "service" DROP CONSTRAINT "service_duration_check";--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "must_change_password" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "barber" ADD CONSTRAINT "barber_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "working_hours" ADD CONSTRAINT "working_hours_barber_id_barber_id_fk" FOREIGN KEY ("barber_id") REFERENCES "public"."barber"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "barber_name_unique" ON "barber" USING btree (lower("name"));--> statement-breakpoint
ALTER TABLE "service" ADD CONSTRAINT "service_duration_check" CHECK (duration_minutes > 0 and duration_minutes <= 480 and duration_minutes % 15 = 0);