import { sql } from 'drizzle-orm';
import type { TeamPackageCycle, TeamPackageSeats } from '@taskin/contracts';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, instant, uuidPk } from './columns.js';
import { paymentGatewayProvider, paymentTransactionStatus } from './enums.js';
import { users } from './identity.js';
import { plans, workspaces } from './tenancy.js';

/**
 * One row per payment attempt. The gateway's `authority` is unique per gateway and mode, so a repeated
 * callback cannot fulfil the same payment twice. Amounts are Rial (`IRR`), the unit
 * the Iranian PSPs charge in; the API shows Toman where the UI asks for it.
 *
 * Tenant table: `workspace_id` and row-level security, like every other table in `tenancy.ts`.
 */
export const paymentTransactions = pgTable(
  'payment_transactions',
  {
    id: uuidPk(),
    // Keep the accounting row when a workspace is permanently purged.
    workspaceId: uuid().references(() => workspaces.id, { onDelete: 'set null' }),
    /** The plan the workspace bought; there is no subscription ledger yet. */
    subscriptionId: uuid(),
    /** The plan id from `plans`, applied to the workspace when the payment settles. */
    planId: text()
      .notNull()
      .references(() => plans.id),
    packageSeats: integer().$type<TeamPackageSeats>(),
    packageStorageBytes: bigint({ mode: 'number' }),
    billingCycle: text().$type<TeamPackageCycle>(),
    periodStart: instant(),
    periodEnd: instant(),
    sandbox: boolean().notNull().default(false),
    gateway: paymentGatewayProvider().notNull(),
    /** Rial, a whole number. */
    amount: bigint({ mode: 'number' }).notNull(),
    currency: text().notNull().default('IRR'),
    authority: text().notNull(),
    refId: text(),
    status: paymentTransactionStatus().notNull().default('pending'),
    description: text(),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    verifiedAt: instant(),
  },
  (t) => [
    uniqueIndex('payment_transactions_gateway_authority_uq').on(t.gateway, t.sandbox, t.authority),
    index('payment_transactions_workspace_created_idx').on(t.workspaceId, t.createdAt.desc()),
    index('payment_transactions_status_created_idx').on(t.status, t.createdAt),
    index('payment_transactions_workspace_period_idx')
      .on(t.workspaceId, t.periodEnd.desc())
      .where(sql`${t.periodEnd} is not null`),
    check(
      'payment_transactions_package',
      sql`(${t.packageSeats} is null and ${t.packageStorageBytes} is null and ${t.billingCycle} is null)
        or (${t.planId} = 'team' and ${t.packageSeats} is not null
          and ${t.packageSeats} in (10, 20, 50, 100) and ${t.packageStorageBytes} is not null
          and ${t.packageStorageBytes} > 0 and ${t.billingCycle} is not null
          and ${t.billingCycle} in ('monthly', 'yearly'))`,
    ),
    check(
      'payment_transactions_period',
      sql`(${t.periodStart} is null and ${t.periodEnd} is null
          and (${t.packageSeats} is null or ${t.sandbox} or ${t.status} <> 'success'))
        or (${t.periodStart} is not null and ${t.periodEnd} is not null and ${t.periodEnd} > ${t.periodStart}
          and ${t.status} = 'success' and not ${t.sandbox} and ${t.packageSeats} is not null)`,
    ),
    check('payment_transactions_amount_positive', sql`${t.amount} > 0`),
    check('payment_transactions_currency', sql`${t.currency} in ('IRR', 'IRT')`),
    check(
      'payment_transactions_success_has_ref',
      sql`${t.status} <> 'success' or (${t.refId} is not null and ${t.verifiedAt} is not null)`,
    ),
  ],
);
