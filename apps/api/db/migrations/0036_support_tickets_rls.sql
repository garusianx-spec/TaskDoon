ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.support_attachments ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.support_tickets TO taskin_app;--> statement-breakpoint
GRANT SELECT, INSERT ON public.support_messages, public.support_attachments TO taskin_app;--> statement-breakpoint
REVOKE DELETE ON public.support_tickets FROM taskin_app;--> statement-breakpoint
REVOKE UPDATE, DELETE ON public.support_messages, public.support_attachments FROM taskin_app;--> statement-breakpoint
CREATE POLICY support_ticket_read ON public.support_tickets FOR SELECT TO taskin_app
  USING (requester_id = (SELECT app.current_user_id()) OR (SELECT app.is_site_admin()));--> statement-breakpoint
CREATE POLICY support_ticket_insert ON public.support_tickets FOR INSERT TO taskin_app
  WITH CHECK (requester_id = (SELECT app.current_user_id()));--> statement-breakpoint
CREATE POLICY support_ticket_update ON public.support_tickets FOR UPDATE TO taskin_app
  USING (requester_id = (SELECT app.current_user_id()) OR (SELECT app.is_site_admin()))
  WITH CHECK (requester_id = (SELECT app.current_user_id()) OR (SELECT app.is_site_admin()));--> statement-breakpoint
CREATE POLICY support_message_read ON public.support_messages FOR SELECT TO taskin_app
  USING (EXISTS (SELECT 1 FROM public.support_tickets WHERE id = ticket_id));--> statement-breakpoint
CREATE POLICY support_message_insert ON public.support_messages FOR INSERT TO taskin_app
  WITH CHECK (author_id = (SELECT app.current_user_id()) AND EXISTS (
    SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND (
      (author = 'requester' AND t.requester_id = (SELECT app.current_user_id())) OR
      (author = 'support' AND (SELECT app.is_site_admin()))
    )
  ));--> statement-breakpoint
CREATE POLICY support_attachment_read ON public.support_attachments FOR SELECT TO taskin_app
  USING (EXISTS (SELECT 1 FROM public.support_tickets WHERE id = ticket_id));--> statement-breakpoint
CREATE POLICY support_attachment_insert ON public.support_attachments FOR INSERT TO taskin_app
  WITH CHECK (EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.requester_id = (SELECT app.current_user_id())));
