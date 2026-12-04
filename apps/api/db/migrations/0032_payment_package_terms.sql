ALTER TABLE "payment_transactions" ADD COLUMN "package_seats" integer;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN "package_storage_bytes" bigint;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN "billing_cycle" text;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN "period_start" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN "period_end" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "payment_transactions_workspace_period_idx" ON "payment_transactions" USING btree ("workspace_id","period_end" DESC NULLS LAST) WHERE "payment_transactions"."period_end" is not null;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_package" CHECK (("payment_transactions"."package_seats" is null and "payment_transactions"."package_storage_bytes" is null and "payment_transactions"."billing_cycle" is null)
        or ("payment_transactions"."plan_id" = 'team' and "payment_transactions"."package_seats" is not null
          and "payment_transactions"."package_seats" in (10, 20, 50, 100) and "payment_transactions"."package_storage_bytes" is not null
          and "payment_transactions"."package_storage_bytes" > 0 and "payment_transactions"."billing_cycle" is not null
          and "payment_transactions"."billing_cycle" in ('monthly', 'yearly')));--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_period" CHECK (("payment_transactions"."period_start" is null and "payment_transactions"."period_end" is null
          and ("payment_transactions"."package_seats" is null or "payment_transactions"."sandbox" or "payment_transactions"."status" <> 'success'))
        or ("payment_transactions"."period_start" is not null and "payment_transactions"."period_end" is not null and "payment_transactions"."period_end" > "payment_transactions"."period_start"
          and "payment_transactions"."status" = 'success' and not "payment_transactions"."sandbox" and "payment_transactions"."package_seats" is not null));