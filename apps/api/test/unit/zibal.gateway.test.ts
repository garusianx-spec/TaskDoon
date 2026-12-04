import { describe, expect, it, vi } from 'vitest';
import { ZibalGateway } from '../../src/modules/billing/zibal.gateway.js';

const gatewayUrl = 'https://gateway.zibal.ir';
const merchantId = 'example-merchant';
const verify = { merchantId, authority: '1533727744287', amount: 3500000 };
const paid = { result: 100, status: 1, amount: 3500000, refNumber: 12345 };

describe('Zibal payment API', () => {
  it('creates a checkout using the sandbox merchant and the Zibal checkout path', async () => {
    const send = vi.fn().mockResolvedValue({ result: 100, trackId: 1533727744287 });
    const gateway = new ZibalGateway(gatewayUrl, gatewayUrl, send);
    const callbackUrl = 'https://app.example.test/api/v1/billing/zibal/callback';
    await expect(
      gateway.requestPayment({
        merchantId,
        sandbox: true,
        amount: 3500000,
        callbackUrl,
        description: 'Team',
        orderId: 'order-1',
      }),
    ).resolves.toEqual({
      success: true,
      authority: verify.authority,
      paymentUrl: gatewayUrl + '/start/' + verify.authority,
    });
    expect(send).toHaveBeenCalledWith(gatewayUrl + '/v1/request', {
      merchant: 'zibal',
      amount: 3500000,
      callbackUrl,
      description: 'Team',
      orderId: 'order-1',
    });
  });

  it.each([
    { ...paid, amount: 3499999 },
    { ...paid, status: 2 },
    { ...paid, refNumber: null },
    { ...paid, result: 202 },
  ])('does not verify without matching payment evidence (%j)', async (response) => {
    const gateway = new ZibalGateway(gatewayUrl, gatewayUrl, vi.fn().mockResolvedValue(response));
    await expect(gateway.verifyPayment(verify)).resolves.toEqual({ success: false });
  });

  it('rejects a null reference even when the production verification reports a matching payment', async () => {
    const send = vi.fn().mockResolvedValue({ ...paid, refNumber: null });
    const gateway = new ZibalGateway(gatewayUrl, gatewayUrl, send);
    await expect(gateway.verifyPayment({ ...verify, sandbox: false })).resolves.toEqual({
      success: false,
    });
    expect(send).toHaveBeenCalledWith(gatewayUrl + '/v1/verify', {
      merchant: merchantId,
      trackId: Number(verify.authority),
    });
  });

  it('accepts a null reference from a successful sandbox verification', async () => {
    const gateway = new ZibalGateway(
      gatewayUrl,
      gatewayUrl,
      vi.fn().mockResolvedValue({ ...paid, refNumber: null }),
    );
    await expect(gateway.verifyPayment({ ...verify, sandbox: true })).resolves.toEqual({
      success: true,
    });
  });

  it.each([
    { ...paid, amount: 3499999, refNumber: null },
    { ...paid, status: 2, refNumber: null },
    { ...paid, result: 202, refNumber: null },
    { ...paid, refNumber: undefined },
    { ...paid, refNumber: 0 },
  ])('still requires valid sandbox payment evidence (%j)', async (response) => {
    const gateway = new ZibalGateway(gatewayUrl, gatewayUrl, vi.fn().mockResolvedValue(response));
    await expect(gateway.verifyPayment({ ...verify, sandbox: true })).resolves.toEqual({ success: false });
  });

  it('uses inquiry to recover an already verified payment with matching evidence', async () => {
    const send = vi.fn().mockResolvedValueOnce({ result: 201 }).mockResolvedValueOnce(paid);
    const gateway = new ZibalGateway(gatewayUrl, gatewayUrl, send);
    await expect(gateway.verifyPayment(verify)).resolves.toEqual({ success: true, refId: '12345' });
    const payload = { merchant: merchantId, trackId: 1533727744287 };
    expect(send.mock.calls).toEqual([
      [gatewayUrl + '/v1/verify', payload],
      [gatewayUrl + '/v1/inquiry', payload],
    ]);
  });
});
