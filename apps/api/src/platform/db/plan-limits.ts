import { type SQL, sql } from 'drizzle-orm';
import type { PlanLimits } from '@taskin/contracts';

function activePackage(workspace: SQL, value: SQL): SQL {
  return sql`(select ${value} from payment_transactions term
    where term.workspace_id = ${workspace}.id
      and term.period_start <= now() and term.period_end > now()
    order by term.period_end desc limit 1)`;
}

/** An active paid term takes precedence. The stored base plan applies outside paid periods. */
export function effectivePlanId(workspaceAlias: string): SQL<string> {
  const workspace = sql.raw(workspaceAlias);
  return sql<string>`coalesce(${activePackage(workspace, sql`term.plan_id`)}, ${workspace}.plan_id)`;
}

/** Merge timed package quotas and then explicit platform overrides into the effective base limits. */
export function effectiveLimits(workspaceAlias: string, planAlias: string): SQL<PlanLimits> {
  const workspace = sql.raw(workspaceAlias);
  const plan = sql.raw(planAlias);
  const packageLimits = activePackage(
    workspace,
    sql`jsonb_build_object('maxMembers', term.package_seats, 'storageBytes', term.package_storage_bytes)`,
  );
  return sql<PlanLimits>`(${plan}.limits || coalesce(${packageLimits}, '{}'::jsonb)
    || coalesce(${workspace}.limit_overrides, '{}'::jsonb))`;
}

export const EFFECTIVE_PLAN_ID = effectivePlanId('workspaces');
export const EFFECTIVE_LIMITS = effectiveLimits('workspaces', 'plans');

/** The same merge in memory, for a plan already loaded. */
export function mergeLimits(plan: PlanLimits, overrides: Partial<PlanLimits> | null | undefined): PlanLimits {
  return overrides ? { ...plan, ...overrides } : plan;
}
