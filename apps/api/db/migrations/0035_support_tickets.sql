CREATE TABLE "support_attachments" (
	"ticket_id" uuid PRIMARY KEY NOT NULL,
	"filename" varchar(180) NOT NULL,
	"media_type" text NOT NULL,
	"size" integer NOT NULL,
	"data" "bytea" NOT NULL,
	CONSTRAINT "support_attachment_size_check" CHECK ("support_attachments"."size" between 1 and 524288 and "support_attachments"."size" = octet_length("support_attachments"."data"))
);
--> statement-breakpoint
CREATE TABLE "support_messages" (
	"id" uuid PRIMARY KEY DEFAULT app.uuidv7() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"author_id" uuid,
	"author" text NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_message_author_check" CHECK ("support_messages"."author" in ('requester', 'support')),
	CONSTRAINT "support_message_length_check" CHECK (length("support_messages"."message") between 1 and 4000)
);
--> statement-breakpoint
CREATE TABLE "support_tickets" (
	"id" uuid PRIMARY KEY DEFAULT app.uuidv7() NOT NULL,
	"number" integer GENERATED ALWAYS AS IDENTITY (sequence name "support_tickets_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"requester_id" uuid NOT NULL,
	"subject" varchar(140) NOT NULL,
	"category" text NOT NULL,
	"priority" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_ticket_number_uq" UNIQUE("number"),
	CONSTRAINT "support_ticket_category_check" CHECK ("support_tickets"."category" in ('technical', 'billing', 'suggestion', 'other')),
	CONSTRAINT "support_ticket_priority_check" CHECK ("support_tickets"."priority" in ('normal', 'high', 'urgent')),
	CONSTRAINT "support_ticket_status_check" CHECK ("support_tickets"."status" in ('open', 'reviewing', 'answered', 'closed'))
);
--> statement-breakpoint
ALTER TABLE "support_attachments" ADD CONSTRAINT "support_attachments_ticket_id_support_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."support_tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_ticket_id_support_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."support_tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_requester_id_users_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "support_message_ticket_idx" ON "support_messages" USING btree ("ticket_id","created_at","id");--> statement-breakpoint
CREATE INDEX "support_ticket_requester_idx" ON "support_tickets" USING btree ("requester_id","updated_at","id");--> statement-breakpoint
CREATE INDEX "support_ticket_updated_idx" ON "support_tickets" USING btree ("updated_at","id");