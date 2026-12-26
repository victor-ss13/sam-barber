CREATE TABLE "demo_state" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"prepared_at" timestamp with time zone NOT NULL,
	"reset_at" timestamp with time zone,
	CONSTRAINT "demo_state_single_check" CHECK (id)
);
--> statement-breakpoint
CREATE TABLE "visitor_usage" (
	"visitor" text NOT NULL,
	"kind" text NOT NULL,
	"day" date NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "visitor_usage_visitor_kind_day_pk" PRIMARY KEY("visitor","kind","day"),
	CONSTRAINT "visitor_usage_visitor_check" CHECK (visitor ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "visitor_usage_kind_check" CHECK (kind in ('booking', 'staff_booking', 'code')),
	CONSTRAINT "visitor_usage_count_check" CHECK (count > 0)
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "demo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_demo_check" CHECK (not demo or role in ('admin', 'barber'));