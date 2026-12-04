/**
 * Subscription and Billing contracts.
 * Defines models for workspace plans, active subscriptions, and payment gateway interfaces.
 */
export type PlanType = 'free' | 'pro' | 'enterprise';
export type SubscriptionStatus = 'active' | 'past_due' | 'expired' | 'canceled';
export interface SubscriptionView {
  readonly id: string;
  readonly workspaceId: string;
  readonly planType: PlanType;
  readonly status: SubscriptionStatus;
  readonly currentPeriodStart: string;
  readonly currentPeriodEnd: string;
  readonly maxMembers: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}
export const PAYMENT_GATEWAY_PROVIDERS = [
  'zarinpal',
  'zibal',
] as const satisfies readonly PaymentGatewayProvider[];
export type PaymentGatewayProvider = 'zarinpal' | 'zibal';
export const PAYMENT_TRANSACTION_STATUSES = [
  'pending',
  'success',
  'failed',
] as const satisfies readonly PaymentTransactionStatus[];
export type PaymentTransactionStatus = 'pending' | 'success' | 'failed';
export interface PaymentTransactionView {
  readonly id: string;
  readonly workspaceId: string;
  readonly subscriptionId?: string | null;
  readonly gateway: PaymentGatewayProvider;
  readonly amount: number;
  readonly currency: 'IRR' | 'IRT';
  readonly authority: string;
  readonly refId?: string | null;
  readonly status: PaymentTransactionStatus;
  readonly description?: string | null;
  readonly createdAt: string;
  readonly verifiedAt?: string | null;
}
export interface PaymentRequestParams {
  readonly merchantId: string;
  readonly amount: number;
  readonly description: string;
  readonly callbackUrl: string;
  readonly orderId?: string;
  readonly mobile?: string;
  readonly email?: string;
  readonly sandbox?: boolean;
}
export interface PaymentRequestResult {
  readonly success: boolean;
  readonly authority: string;
  readonly paymentUrl: string;
  readonly errorCode?: string | number;
  readonly errorMessage?: string;
}
export interface PaymentVerifyParams {
  readonly merchantId: string;
  readonly amount: number;
  readonly authority: string;
  readonly sandbox?: boolean;
}
export interface PaymentVerifyResult {
  readonly success: boolean;
  readonly refId?: string;
  readonly cardPan?: string;
  readonly errorCode?: string | number;
  readonly errorMessage?: string;
}
/**
 * Standard Payment Gateway Interface.
 * Implementations for Zarinpal, Zibal, or any Iranian payment service provider (PSP).
 */
export interface PaymentGateway {
  readonly provider: PaymentGatewayProvider;
  requestPayment(params: PaymentRequestParams): Promise<PaymentRequestResult>;
  verifyPayment(params: PaymentVerifyParams): Promise<PaymentVerifyResult>;
}

/** `POST /workspaces/:workspaceId/billing/payments`: the plan to pay for. */
export interface CreatePaymentBody {
  readonly planId: string;
  /** Together, the displayed price and mode opt in to returning to the workspace billing page. */
  readonly expectedAmount?: number;
  readonly expectedSandbox?: boolean;
}

export interface PaymentOfferView {
  readonly planId: string;
  readonly name: string;
  readonly amount: number;
  readonly currency: 'IRR';
  readonly sandbox: boolean;
}

export interface PaymentStatusView {
  readonly status: PaymentTransactionStatus;
  readonly sandbox: boolean;
  readonly amount: number;
  readonly currency: 'IRR' | 'IRT';
}

/** Where to send the browser after the gateway redirects back. */
export interface PaymentCheckoutView {
  readonly transactionId: string;
  readonly authority: string;
  readonly paymentUrl: string;
  readonly amount: number;
  readonly currency: 'IRR' | 'IRT';
}
