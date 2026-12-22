CREATE TABLE "service" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"duration_minutes" integer NOT NULL,
	"price_cents" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_name_trimmed_check" CHECK (name <> '' and name !~ '^\s|\s$'),
	CONSTRAINT "service_duration_check" CHECK (duration_minutes > 0 and duration_minutes % 15 = 0),
	CONSTRAINT "service_price_check" CHECK (price_cents >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "service_name_unique" ON "service" USING btree (lower("name"));