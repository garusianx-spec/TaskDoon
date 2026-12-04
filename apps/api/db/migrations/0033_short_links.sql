CREATE TABLE "short_links" (
	"id" uuid PRIMARY KEY DEFAULT app.uuidv7() NOT NULL,
	"code" varchar(32) NOT NULL,
	"target_url" text NOT NULL,
	"title" varchar(160),
	"description" varchar(500),
	"clicks" bigint DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "short_links_code_check" CHECK ("short_links"."code" ~ '^[a-z0-9][a-z0-9-]{2,31}$'),
	CONSTRAINT "short_links_target_check" CHECK (length("short_links"."target_url") <= 2048 and "short_links"."target_url" ~ '^https?://'),
	CONSTRAINT "short_links_clicks_check" CHECK ("short_links"."clicks" between 0 and 9007199254740991)
);
--> statement-breakpoint
ALTER TABLE "short_links" ADD CONSTRAINT "short_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "short_links_code_uq" ON "short_links" USING btree ("code");