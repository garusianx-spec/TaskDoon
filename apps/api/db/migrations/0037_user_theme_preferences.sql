ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "theme_mode" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "theme_accent" text;--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_theme_mode";--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_theme_mode" CHECK ("users"."theme_mode" is null or "users"."theme_mode" in ('system', 'light', 'dark'));--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT IF EXISTS "users_theme_accent";--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_theme_accent" CHECK ("users"."theme_accent" is null or "users"."theme_accent" in ('indigo', 'teal', 'violet', 'rose', 'amber', 'ocean'));
