CREATE TABLE "customer_access" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"phone" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "customer_access_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "customer_access_phone_check" CHECK (phone ~ '^[0-9]{11}$'),
	CONSTRAINT "customer_access_token_hash_check" CHECK (token_hash ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "customer_access_order_check" CHECK (created_at < expires_at)
);
--> statement-breakpoint
CREATE TABLE "verification_code" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"contact" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	CONSTRAINT "verification_code_contact_check" CHECK (contact <> ''),
	CONSTRAINT "verification_code_hash_check" CHECK (code_hash ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "verification_code_attempts_check" CHECK (attempts between 0 and 5),
	CONSTRAINT "verification_code_order_check" CHECK (created_at < expires_at)
);
--> statement-breakpoint
CREATE INDEX "verification_code_contact_created_at_idx" ON "verification_code" USING btree ("contact","created_at");