import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  CreatePaymentBody,
  PaymentCheckoutView,
  PaymentOfferView,
  PaymentStatusView,
  PaymentTransactionStatus,
} from '@taskin/contracts';
import { and, eq, isNull } from 'drizzle-orm';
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
      const amount = this.configuredAmount(planId);
      if (workspace.planId !== 'free') throw new ApiError('CONFLICT', 'Workspace already has a paid plan.');
      const [plan] = await tx.select({ name: plans.name }).from(plans).where(eq(plans.id, planId));
      if (!plan) throw ApiError.notFound('Payable plan');
      return { planId, name: plan.name, amount, sandbox, currency: 'IRR' };
    });
  }

  async checkout(workspaceId: string, userId: string, body: CreatePaymentBody): Promise<PaymentCheckoutView> {
    const { planId, expectedAmount, expectedSandbox } = body;
    const browserCheckout = expectedAmount !== undefined || expectedSandbox !== undefined;
    const scope = { workspaceId, userId };
    await this.units.run(scope, async ({ tx }) => {
      const workspace = await this.requireOwner(tx, workspaceId, userId);
      if (browserCheckout && workspace.planId !== 'free') {
        throw new ApiError('CONFLICT', 'Workspace already has a paid plan.');
      }
      const [plan] = await tx.select({ id: plans.id }).from(plans).where(eq(plans.id, planId));
      if (!plan || planId === 'free' || (browserCheckout && planId !== 'team'))
        throw ApiError.notFound('Payable plan');
    });

    const { merchantId, sandbox } = this.gatewayMode();
    const env = this.config.env;
    const amount = this.configuredAmount(planId);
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

    const description = `TaskDoon workspace plan: ${planId}`;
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
      await this.requireOwner(tx, workspaceId, userId);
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
      });
      await this.audit.write(tx, {
        action: 'billing.payment.create',
        workspaceId,
        resourceType: 'payment_transaction',
        resourceId: transactionId,
        changes: { after: { planId, amount, sandbox } },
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
        })
        .from(paymentTransactions)
        .where(
          and(eq(paymentTransactions.id, transactionId), eq(paymentTransactions.workspaceId, workspaceId)),
        );
      if (!payment) throw ApiError.notFound('Payment');
      return { ...payment, currency: payment.currency === 'IRT' ? 'IRT' : 'IRR' };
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
      const [settled] = await tx
        .update(paymentTransactions)
        .set({ status: 'success', refId, verifiedAt: new Date() })
        .where(and(matches, eq(paymentTransactions.status, 'pending')))
        .returning({ planId: paymentTransactions.planId });

      if (settled && !sandbox) {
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
          changes: { after: { planId: settled.planId, status: 'success', sandbox } },
        });
      }
      return { status: 'success' };
    });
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

  private configuredAmount(planId: string): number {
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
