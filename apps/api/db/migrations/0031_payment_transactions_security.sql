-- Tenant isolation for payment rows: the same policy shape as every other tenant table.
ALTER TABLE payment_transactions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE payment_transactions FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY payment_transactions_tenant ON payment_transactions
  USING (workspace_id = (SELECT app.current_workspace_id()))
  WITH CHECK (workspace_id = (SELECT app.current_workspace_id()));--> statement-breakpoint

-- A payment attempt is an accounting record: the application appends and settles it, never erases it.
REVOKE DELETE, TRUNCATE ON payment_transactions FROM taskin_app;--> statement-breakpoint

-- Keep the isolated admin role read-only and let it reconcile payments.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'taskin_platform_admin') THEN
    GRANT SELECT ON payment_transactions TO taskin_platform_admin;
  END IF;
END
$$;