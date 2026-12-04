CREATE TYPE "public"."payment_gateway_provider" AS ENUM('zarinpal', 'zibal');--> statement-breakpoint
CREATE TYPE "public"."payment_transaction_status" AS ENUM('pending', 'success', 'failed');--> statement-breakpoint
CREATE TABLE "payment_transactions" (
	"id" uuid PRIMARY KEY DEFAULT app.uuidv7() NOT NULL,
	"workspace_id" uuid,
	"subscription_id" uuid,
	"plan_id" text NOT NULL,
	"sandbox" boolean DEFAULT false NOT NULL,
	"gateway" "payment_gateway_provider" NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text DEFAULT 'IRR' NOT NULL,
	"authority" text NOT NULL,
	"ref_id" text,
	"status" "payment_transaction_status" DEFAULT 'pending' NOT NULL,
	"description" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"verified_at" timestamp with time zone,
	CONSTRAINT "payment_transactions_amount_positive" CHECK ("payment_transactions"."amount" > 0),
	CONSTRAINT "payment_transactions_currency" CHECK ("payment_transactions"."currency" in ('IRR', 'IRT')),
	CONSTRAINT "payment_transactions_success_has_ref" CHECK ("payment_transactions"."status" <> 'success' or ("payment_transactions"."ref_id" is not null and "payment_transactions"."verified_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_transactions_gateway_authority_uq" ON "payment_transactions" USING btree ("gateway","sandbox","authority");--> statement-breakpoint
CREATE INDEX "payment_transactions_workspace_created_idx" ON "payment_transactions" USING btree ("workspace_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "payment_transactions_status_created_idx" ON "payment_transactions" USING btree ("status","created_at");