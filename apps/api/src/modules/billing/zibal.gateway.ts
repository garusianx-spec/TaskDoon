import type {
  PaymentGateway,
  PaymentRequestParams,
  PaymentRequestResult,
  PaymentVerifyParams,
  PaymentVerifyResult,
} from '@taskin/contracts';

interface ZibalResponse {
  readonly result?: unknown;
  readonly trackId?: unknown;
  readonly amount?: unknown;
  readonly status?: unknown;
  readonly refNumber?: unknown;
}

type Send = (url: string, body: object) => Promise<ZibalResponse>;

async function sendJson(url: string, body: object): Promise<ZibalResponse> {
  const response = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('Zibal returned an HTTP error');
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    throw new Error('Zibal returned an invalid response');
  return payload;
}

function numericId(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value);
  if (typeof value === 'string' && /^[1-9]\d{0,31}$/.test(value)) return value;
  return undefined;
}

export class ZibalGateway implements PaymentGateway {
  readonly provider = 'zibal';

  constructor(
    private readonly apiBaseUrl: string,
    private readonly gatewayBaseUrl: string,
    private readonly send: Send = sendJson,
  ) {}

  async requestPayment(params: PaymentRequestParams): Promise<PaymentRequestResult> {
    const response = await this.post('request', {
      merchant: params.sandbox ? 'zibal' : params.merchantId,
      amount: params.amount,
      callbackUrl: params.callbackUrl,
      description: params.description,
      ...(params.orderId ? { orderId: params.orderId } : {}),
      ...(params.mobile ? { mobile: params.mobile } : {}),
    });
    const authority = numericId(response.trackId);
    if (response.result !== 100 || !authority) return { success: false, authority: '', paymentUrl: '' };
    return {
      success: true,
      authority,
      paymentUrl: new URL(`/start/${authority}`, this.gatewayBaseUrl).href,
    };
  }

  async verifyPayment(params: PaymentVerifyParams): Promise<PaymentVerifyResult> {
    const trackId = Number(params.authority);
    if (!Number.isSafeInteger(trackId) || String(trackId) !== params.authority || trackId <= 0)
      return { success: false };

    const body = { merchant: params.sandbox ? 'zibal' : params.merchantId, trackId };
    const verification = await this.post('verify', body);
    // The gateway can have verified the payment before our database committed it.
    const response = verification.result === 201 ? await this.post('inquiry', body) : verification;
    if (response.result !== 100 || response.status !== 1 || response.amount !== params.amount)
      return { success: false };

    const refId = numericId(response.refNumber);
    if (refId) return { success: true, refId };
    return { success: params.sandbox === true && response.refNumber === null };
  }

  private post(operation: 'request' | 'verify' | 'inquiry', body: object): Promise<ZibalResponse> {
    return this.send(new URL(`/v1/${operation}`, this.apiBaseUrl).href, body);
  }
}
