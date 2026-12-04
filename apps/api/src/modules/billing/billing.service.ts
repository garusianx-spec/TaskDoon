import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  CreatePaymentBody,
  PaymentCheckoutView,
  PaymentOfferView,
  PaymentStatusView,
  PaymentTransactionStatus,
} from '@taskin/contracts';
import { TEAM_PACKAGE_CATALOG, TEAM_PACKAGE_CYCLES, TEAM_PACKAGE_SEATS } from '@taskin/contracts';
import type { TeamPackageOffersView, TeamPackageSelection } from '@taskin/contracts';
import { and, asc, desc, eq, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import { AppConfig } from '../../config/app-config.js';
import { AuditWriter } from '../../platform/audit/audit-writer.js';
import { paymentTransactions, plans, workspaces } from '../../platform/db/schema/index.js';
import type { Tx } from '../../platform/db/database.js';
import { UnitOfWork } from '../../platform/db/unit-of-work.js';
import { ApiError } from '../../platform/http/api-error.js';
import { ZibalGateway } from './zibal.gateway.js';

export interface SettlementView {
  readonly status: PaymentTransactionStatus;
}

@Injectable()
export class BillingService {
  private readonly gateway: ZibalGateway;

  constructor(
    private readonly config: AppConfig,
    private readonly units: UnitOfWork,
    private readonly audit: AuditWriter,
  ) {
    this.gateway = new ZibalGateway(config.env.ZIBAL_API_BASE_URL, config.env.ZIBAL_GATEWAY_BASE_URL);
  }

  async offer(workspaceId: string, userId: string): Promise<PaymentOfferView> {
    const planId = 'team';
    return this.units.run({ workspaceId, userId }, async ({ tx }) => {
      const workspace = await this.requireOwner(tx, workspaceId, userId);
      const { sandbox } = this.gatewayMode();
      const amount = this.legacyAmount(planId, sandbox);
      if (workspace.planId !== 'free') throw new ApiError('CONFLICT', 'Workspace already has a paid plan.');
      const [plan] = await tx.select({ name: plans.name }).from(plans).where(eq(plans.id, planId));
      if (!plan) throw ApiError.notFound('Payable plan');
      return { planId, name: plan.name, amount, sandbox, currency: 'IRR' };
    });
  }

  async offers(workspaceId: string, userId: string): Promise<TeamPackageOffersView> {
    return this.units.run({ workspaceId, userId }, async ({ tx }) => {
      const workspace = await this.requireOwner(tx, workspaceId, userId);
      this.requirePackageEligible(workspace.planId);
      const { sandbox } = this.gatewayMode();
      const scheduled = await tx
        .select({
          seats: paymentTransactions.packageSeats,
          cycle: paymentTransactions.billingCycle,
          periodStart: paymentTransactions.periodStart,
          periodEnd: paymentTransactions.periodEnd,
        })
        .from(paymentTransactions)
        .where(
          and(
            eq(paymentTransactions.workspaceId, workspaceId),
            gt(paymentTransactions.periodEnd, sql`now()`),
          ),
        )
        .orderBy(asc(paymentTransactions.periodEnd));
      return {
        offers: TEAM_PACKAGE_SEATS.flatMap((seats) =>
          TEAM_PACKAGE_CYCLES.map((cycle) => ({
            planId: 'team',
            name: 'تیمی',
            seats,
            cycle,
            storageGiB: TEAM_PACKAGE_CATALOG[seats].storageGiB,
            amount: TEAM_PACKAGE_CATALOG[seats][cycle],
            currency: 'IRR' as const,
            sandbox,
          })),
        ),
        terms: scheduled.flatMap(({ seats, cycle, periodStart, periodEnd }) =>
          seats && cycle && periodStart && periodEnd
            ? [{ seats, cycle, periodStart: periodStart.toISOString(), periodEnd: periodEnd.toISOString() }]
            : [],
        ),
      };
    });
  }

  async checkout(workspaceId: string, userId: string, body: CreatePaymentBody): Promise<PaymentCheckoutView> {
    const { planId, seats, cycle, expectedAmount, expectedSandbox } = body;
    const explicitPackage = seats !== undefined || cycle !== undefined;
    if (explicitPackage && (planId !== 'team' || !seats || !cycle)) {
      throw ApiError.validation([
        { field: 'seats', message: 'A team package requires both seats and cycle.' },
      ]);
    }
    const selected: TeamPackageSelection | undefined =
      planId === 'team' ? { seats: seats ?? 10, cycle: cycle ?? 'monthly' } : undefined;
    const browserCheckout = expectedAmount !== undefined || expectedSandbox !== undefined;
    const scope = { workspaceId, userId };
    await this.units.run(scope, async ({ tx }) => {
      const workspace = await this.requireOwner(tx, workspaceId, userId);
      if (selected || browserCheckout) this.requirePackageEligible(workspace.planId);
      const [plan] = await tx.select({ id: plans.id }).from(plans).where(eq(plans.id, planId));
      if (!plan || planId === 'free' || (browserCheckout && planId !== 'team'))
        throw ApiError.notFound('Payable plan');
    });

    const { merchantId, sandbox } = this.gatewayMode();
    const env = this.config.env;
    const amount =
      explicitPackage && selected
        ? TEAM_PACKAGE_CATALOG[selected.seats][selected.cycle]
        : this.legacyAmount(planId, sandbox);
    if (browserCheckout && (expectedAmount !== amount || expectedSandbox !== sandbox)) {
      throw new ApiError('CONFLICT', 'The payment offer changed. Fetch it again.');
    }

    const transactionId = randomUUID();
    const callback = new URL(
      '/api/v1/billing/zibal/callback',
      env.PUBLIC_API_ORIGIN ?? env.PUBLIC_WEB_ORIGIN,
    );
    callback.searchParams.set('workspaceId', workspaceId);
    callback.searchParams.set('transactionId', transactionId);
    callback.searchParams.set('signature', this.signature(workspaceId, transactionId));
    if (browserCheckout) callback.searchParams.set('returnToApp', '1');

    const description = selected
      ? `TaskDoon workspace plan: ${planId} / ${selected.seats} seats / ${selected.cycle}`
      : `TaskDoon workspace plan: ${planId}`;
    const payment = await this.callGateway(() =>
      this.gateway.requestPayment({
        merchantId,
        sandbox,
        amount,
        description,
        callbackUrl: callback.href,
        orderId: transactionId,
      }),
    );
    if (!payment.success) throw new ApiError('PAYMENT_UNAVAILABLE');

    await this.units.run(scope, async ({ tx }) => {
      const workspace = await this.requireOwner(tx, workspaceId, userId);
      if (selected) this.requirePackageEligible(workspace.planId);
      await tx.insert(paymentTransactions).values({
        id: transactionId,
        workspaceId,
        planId,
        gateway: 'zibal',
        sandbox,
        amount,
        authority: payment.authority,
        description,
        createdBy: userId,
        ...(selected && {
          packageSeats: selected.seats,
          packageStorageBytes: TEAM_PACKAGE_CATALOG[selected.seats].storageGiB * 1024 ** 3,
          billingCycle: selected.cycle,
        }),
      });
      await this.audit.write(tx, {
        action: 'billing.payment.create',
        workspaceId,
        resourceType: 'payment_transaction',
        resourceId: transactionId,
        changes: { after: { planId, amount, sandbox, ...selected } },
      });
    });

    return {
      transactionId,
      authority: payment.authority,
      paymentUrl: payment.paymentUrl,
      amount,
      currency: 'IRR',
    };
  }

  async callback(
    workspaceId: string,
    transactionId: string,
    signature: string,
    trackId: string,
    success: string,
  ): Promise<SettlementView> {
    if (!/^[a-f0-9]{64}$/.test(signature)) throw ApiError.notFound('Payment');
    const expected = this.signature(workspaceId, transactionId);
    if (!timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex')))
      throw ApiError.notFound('Payment');

    return this.settle(workspaceId, transactionId, trackId, success === '1');
  }

  browserReturnUrl(workspaceId: string, transactionId: string): string {
    const url = new URL('/more/workspace/billing', this.config.env.PUBLIC_WEB_ORIGIN);
    url.searchParams.set('workspaceId', workspaceId);
    url.searchParams.set('transactionId', transactionId);
    return url.href;
  }

  async status(workspaceId: string, userId: string, transactionId: string): Promise<PaymentStatusView> {
    return this.units.run({ workspaceId, userId }, async ({ tx }) => {
      await this.requireOwner(tx, workspaceId, userId);
      const [payment] = await tx
        .select({
          status: paymentTransactions.status,
          sandbox: paymentTransactions.sandbox,
          amount: paymentTransactions.amount,
          currency: paymentTransactions.currency,
          seats: paymentTransactions.packageSeats,
          cycle: paymentTransactions.billingCycle,
          periodStart: paymentTransactions.periodStart,
          periodEnd: paymentTransactions.periodEnd,
        })
        .from(paymentTransactions)
        .where(
          and(eq(paymentTransactions.id, transactionId), eq(paymentTransactions.workspaceId, workspaceId)),
        );
      if (!payment) throw ApiError.notFound('Payment');
      const { status, sandbox, amount, currency, seats, cycle, periodStart, periodEnd } = payment;
      const selection = seats && cycle ? { seats, cycle } : undefined;
      return {
        status,
        sandbox,
        amount,
        currency: currency === 'IRT' ? 'IRT' : 'IRR',
        ...(selection && { package: selection }),
        ...(selection &&
          periodStart &&
          periodEnd && {
            term: {
              ...selection,
              periodStart: periodStart.toISOString(),
              periodEnd: periodEnd.toISOString(),
            },
          }),
      };
    });
  }

  async verify(workspaceId: string, userId: string, transactionId: string): Promise<SettlementView> {
    await this.units.run({ workspaceId, userId }, async ({ tx }) => {
      await this.requireOwner(tx, workspaceId, userId);
    });
    return this.settle(workspaceId, transactionId);
  }

  private async settle(
    workspaceId: string,
    transactionId: string,
    trackId?: string,
    verifyPayment = true,
  ): Promise<SettlementView> {
    const scope = { workspaceId, userId: null };
    const matches = and(
      eq(paymentTransactions.id, transactionId),
      eq(paymentTransactions.workspaceId, workspaceId),
      eq(paymentTransactions.gateway, 'zibal'),
      trackId === undefined ? undefined : eq(paymentTransactions.authority, trackId),
    );
    const [payment] = await this.units.run(scope, ({ tx }) =>
      tx.select().from(paymentTransactions).where(matches),
    );
    if (!payment) throw ApiError.notFound('Payment');
    if (payment.status !== 'pending' || !verifyPayment) return { status: payment.status };

    const { merchantId, sandbox } = this.gatewayMode();
    if (payment.sandbox !== sandbox) throw new ApiError('PAYMENT_UNAVAILABLE');
    const verified = await this.callGateway(() =>
      this.gateway.verifyPayment({
        merchantId,
        sandbox,
        amount: payment.amount,
        authority: payment.authority,
      }),
    );
    if (!verified.success || (!verified.refId && !sandbox)) throw new ApiError('PAYMENT_FAILED');
    // Zibal can confirm a sandbox payment without issuing a reference number.
    const refId = verified.refId ?? `sandbox:${payment.authority}`;

    return this.units.run(scope, async ({ tx }) => {
      // Serialize fulfilment per workspace before reading the end of the last prepaid term.
      const period =
        !sandbox && payment.billingCycle ? await this.nextPeriod(tx, workspaceId, payment.billingCycle) : {};
      const [settled] = await tx
        .update(paymentTransactions)
        .set({ status: 'success', refId, verifiedAt: new Date(), ...period })
        .where(and(matches, eq(paymentTransactions.status, 'pending')))
        .returning({
          planId: paymentTransactions.planId,
          periodStart: paymentTransactions.periodStart,
          periodEnd: paymentTransactions.periodEnd,
        });

      if (settled && !sandbox && payment.packageSeats === null) {
        const [workspace] = await tx
          .update(workspaces)
          .set({ planId: settled.planId, updatedAt: new Date() })
          .where(and(eq(workspaces.id, workspaceId), isNull(workspaces.deletedAt)))
          .returning({ id: workspaces.id });
        if (!workspace) throw new ApiError('CONFLICT', 'The paid workspace is no longer active.');
      }
      if (settled) {
        await this.audit.write(tx, {
          action: 'billing.payment.settle',
          workspaceId,
          resourceType: 'payment_transaction',
          resourceId: transactionId,
          changes: { after: { ...settled, status: 'success', sandbox } },
        });
      }
      return { status: 'success' };
    });
  }

  private async nextPeriod(tx: Tx, workspaceId: string, cycle: TeamPackageSelection['cycle']) {
    await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .for('update');
    const [last] = await tx
      .select({ end: paymentTransactions.periodEnd })
      .from(paymentTransactions)
      .where(and(eq(paymentTransactions.workspaceId, workspaceId), isNotNull(paymentTransactions.periodEnd)))
      .orderBy(desc(paymentTransactions.periodEnd))
      .limit(1);
    const periodStart = new Date(Math.max(Date.now(), last?.end?.getTime() ?? 0));
    // PostgreSQL clamps month-end dates, including Feb 29, when adding a calendar period.
    const months = cycle === 'yearly' ? 12 : 1;
    const periodEnd = sql`((${periodStart.toISOString()}::timestamptz at time zone 'Asia/Tehran')
      + make_interval(months => ${months})) at time zone 'Asia/Tehran'`;
    return { periodStart, periodEnd };
  }

  private requirePackageEligible(basePlanId: string) {
    if (basePlanId !== 'free')
      throw new ApiError('CONFLICT', 'Workspace already has a legacy or managed plan.');
  }

  private async requireOwner(tx: Tx, workspaceId: string, userId: string) {
    const [workspace] = await tx.select().from(workspaces).where(eq(workspaces.id, workspaceId));
    if (!workspace || workspace.deletedAt) throw ApiError.notFound('Workspace');
    if (workspace.ownerUserId !== userId) throw ApiError.forbidden();
    if (workspace.suspendedAt) throw new ApiError('WORKSPACE_SUSPENDED');
    return workspace;
  }

  private signature(workspaceId: string, transactionId: string): string {
    return createHmac('sha256', Buffer.from(this.config.env.APP_ENCRYPTION_KEY, 'base64'))
      .update(`zibal-callback:${workspaceId}:${transactionId}`)
      .digest('hex');
  }

  private legacyAmount(planId: string, sandbox: boolean): number {
    if (planId === 'team' && !sandbox) return TEAM_PACKAGE_CATALOG[10].monthly;
    const amount = this.config.env.PAYMENT_PLAN_PRICES_RIAL[planId];
    if (!amount || !Number.isSafeInteger(amount) || amount <= 0) throw new ApiError('PAYMENT_UNAVAILABLE');
    return amount;
  }

  private gatewayMode(): { merchantId: string; sandbox: boolean } {
    const { ZIBAL_MERCHANT_ID, ZIBAL_SANDBOX } = this.config.env;
    if (ZIBAL_SANDBOX) return { merchantId: 'zibal', sandbox: true };
    if (!ZIBAL_MERCHANT_ID || ZIBAL_MERCHANT_ID.toLowerCase() === 'zibal')
      throw new ApiError('PAYMENT_UNAVAILABLE');
    return { merchantId: ZIBAL_MERCHANT_ID, sandbox: false };
  }

  private async callGateway<T>(request: () => Promise<T>): Promise<T> {
    try {
      return await request();
    } catch {
      throw new ApiError('PAYMENT_UNAVAILABLE');
    }
  }
}
