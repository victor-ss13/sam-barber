CREATE TABLE "customer_account" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"phone" text NOT NULL,
	"email" text,
	"email_confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "customer_account_phone_unique" UNIQUE("phone"),
	CONSTRAINT "customer_account_first_name_check" CHECK (first_name <> '' and first_name !~ '^\s|\s$'),
	CONSTRAINT "customer_account_last_name_check" CHECK (last_name <> '' and last_name !~ '^\s|\s$'),
	CONSTRAINT "customer_account_phone_check" CHECK (phone ~ '^[0-9]{11}$'),
	CONSTRAINT "customer_account_email_check" CHECK (email <> ''),
	CONSTRAINT "customer_account_confirmed_check" CHECK (email_confirmed_at is null or email is not null)
);
--> statement-breakpoint
ALTER TABLE "customer_access" ALTER COLUMN "phone" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "appointment" ADD COLUMN "customer_account_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_access" ADD COLUMN "account_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "customer_account_confirmed_email_unique" ON "customer_account" USING btree (lower("email")) WHERE email_confirmed_at is not null;--> statement-breakpoint
ALTER TABLE "appointment" ADD CONSTRAINT "appointment_customer_account_id_customer_account_id_fk" FOREIGN KEY ("customer_account_id") REFERENCES "public"."customer_account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_access" ADD CONSTRAINT "customer_access_account_id_customer_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."customer_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointment_customer_account_id_idx" ON "appointment" USING btree ("customer_account_id","starts_at","id");--> statement-breakpoint
CREATE INDEX "customer_access_account_id_idx" ON "customer_access" USING btree ("account_id");--> statement-breakpoint
ALTER TABLE "customer_access" ADD CONSTRAINT "customer_access_subject_check" CHECK (num_nonnulls(phone, account_id) = 1);