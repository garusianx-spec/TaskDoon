ALTER TABLE public.short_links ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.short_links FROM PUBLIC, taskin_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.short_links TO taskin_app;--> statement-breakpoint
CREATE POLICY short_links_admin ON public.short_links FOR ALL TO taskin_app
  USING ((SELECT app.is_site_admin()))
  WITH CHECK ((SELECT app.is_site_admin()));--> statement-breakpoint

-- The public path can resolve one active code and count the visit without giving anonymous
-- requests direct table access. The migration owner owns the table and this function.
CREATE FUNCTION app.resolve_short_link(p_code text, p_count_click boolean)
RETURNS text
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  WITH counted AS (
    UPDATE public.short_links
    SET clicks = LEAST(clicks + 1, 9007199254740991)
    WHERE code = p_code AND is_active AND p_count_click
    RETURNING target_url
  )
  SELECT target_url FROM counted
  UNION ALL
  SELECT target_url FROM public.short_links
  WHERE code = p_code AND is_active AND NOT p_count_click
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.resolve_short_link(text, boolean) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.resolve_short_link(text, boolean) TO taskin_app;
