import type { PaymentCheckoutView } from '@taskin/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bearer, createTestApp, idempotencyKey, ownerWithWorkspace, type TestApp } from './harness.js';

const amount = 3500000;
const trackId = 1533727744287;
const merchant = 'example-merchant';
const gateway = 'https://gateway.example.test';

describe('workspace billing', () => {
  let app: TestApp | undefined;

  afterEach(async () => {
    vi.unstubAllGlobals();
    await app?.close();
    app = undefined;
  });

  it('quotes the browser purchase, returns to billing and isolates the result to the owner', async () => {
    const t = await createTestApp({
      ZIBAL_SANDBOX: 'true',
      ZIBAL_API_BASE_URL: gateway,
      PAYMENT_PLAN_PRICES_RIAL: JSON.stringify({ team: amount }),
    });
    app = t;
    const { owner, workspace } = await ownerWithWorkspace(t);
    const { owner: outsider, workspace: otherWorkspace } = await ownerWithWorkspace(t, 'فضای مستقل');
    const billing = `/api/v1/workspaces/${workspace.id}/billing`;
    const checkout = `${billing}/payments`;
    const quote = { planId: 'team', expectedAmount: amount, expectedSandbox: true };
    const auth = bearer(owner);

    let callbackUrl = '';
    let validPayment = false;
    const fetchGateway = vi.fn(async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      expect(body.merchant).toBe('zibal');
      if (url === gateway + '/v1/request') {
        expect(body.amount).toBe(amount);
        callbackUrl = String(body.callbackUrl);
        return Response.json({ result: 100, trackId });
      }
      expect(url).toBe(gateway + '/v1/verify');
      return Response.json({ result: 100, status: validPayment ? 1 : 2, amount, refNumber: null });
    });
    vi.stubGlobal('fetch', fetchGateway);

    await t.http().get(`${billing}/offer`).expect(401);
    await t.http().get(`${billing}/offer`).set(bearer(outsider)).expect(403);
    await t.http().get(`${billing}/offer`).set(auth).expect(200, {
      planId: 'team',
      name: 'تیمی',
      amount,
      currency: 'IRR',
      sandbox: true,
    });
    for (const stale of [{ expectedAmount: amount - 1 }, { expectedSandbox: false }]) {
      await t
        .http()
        .post(checkout)
        .set(auth)
        .set('Idempotency-Key', idempotencyKey())
        .send({ ...quote, ...stale })
        .expect(409);
    }
    expect(fetchGateway).not.toHaveBeenCalled();
    const created = await t
      .http()
      .post(checkout)
      .set(auth)
      .set('Idempotency-Key', idempotencyKey())
      .send(quote)
      .expect(201);
    const { transactionId } = created.body as PaymentCheckoutView;
    const statusPath = `${checkout}/${transactionId}`;
    const callback = new URL(callbackUrl);
    expect(callback.searchParams.get('returnToApp')).toBe('1');
    callback.searchParams.set('trackId', String(trackId));
    callback.searchParams.set('success', '0');
    const result = new URL('/more/workspace/billing', t.env.PUBLIC_WEB_ORIGIN);
    result.searchParams.set('workspaceId', workspace.id);
    result.searchParams.set('transactionId', transactionId);
    await t
      .http()
      .get(callback.pathname + callback.search)
      .expect(303)
      .expect('Location', result.href);
    expect(fetchGateway).toHaveBeenCalledTimes(1);

    callback.searchParams.set('success', '1');
    await t
      .http()
      .get(callback.pathname + callback.search)
      .expect(303)
      .expect('Location', result.href);
    await t.http().get(statusPath).set(auth).expect(200, {
      status: 'pending',
      sandbox: true,
      amount,
      currency: 'IRR',
    });
    await t.http().get(statusPath).set(bearer(outsider)).expect(403);
    await t
      .http()
      .get(`/api/v1/workspaces/${otherWorkspace.id}/billing/payments/${transactionId}`)
      .set(bearer(outsider))
      .expect(404);

    validPayment = true;
    await t.http().post(`${statusPath}/verify`).set(auth).expect(200, { status: 'success' });
    await t.http().get(statusPath).set(auth).expect(200, {
      status: 'success',
      sandbox: true,
      amount,
      currency: 'IRR',
    });
  });

  it.each([false, true])('settles a valid payment at most once (sandbox=%s)', async (sandbox) => {
    const t = await createTestApp({
      ZIBAL_MERCHANT_ID: merchant,
      ZIBAL_SANDBOX: String(sandbox),
      ZIBAL_API_BASE_URL: gateway,
      PAYMENT_PLAN_PRICES_RIAL: JSON.stringify({ team: amount }),
    });
    app = t;
    const { owner, workspace } = await ownerWithWorkspace(t);
    const { owner: outsider, workspace: otherWorkspace } = await ownerWithWorkspace(t, 'فضای مستقل');
    const endpoint = `/api/v1/workspaces/${workspace.id}/billing/payments`;
    const key = idempotencyKey();
    let callbackUrl = '';
    let responseAmount = amount - 1;
    let refNumber: number | null = null;
    const request = vi.fn(async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      expect(body.merchant).toBe(sandbox ? 'zibal' : merchant);
      if (url === gateway + '/v1/request') {
        expect(body.amount).toBe(amount);
        expect(typeof body.orderId).toBe('string');
        callbackUrl = String(body.callbackUrl);
        return Response.json({ result: 100, trackId });
      }
      expect(url).toBe(gateway + '/v1/verify');
      expect(body.trackId).toBe(trackId);
      return Response.json({ result: 100, status: 1, amount: responseAmount, refNumber });
    });
    vi.stubGlobal('fetch', request);

    await t
      .http()
      .post(endpoint)
      .set(bearer(outsider))
      .set('Idempotency-Key', key)
      .send({ planId: 'team' })
      .expect(403);
    await t
      .http()
      .post(endpoint)
      .set(bearer(owner))
      .set('Idempotency-Key', key)
      .send({ planId: 'team', amount: 1 })
      .expect(400);
    const checkout = await t
      .http()
      .post(endpoint)
      .set(bearer(owner))
      .set('Idempotency-Key', key)
      .send({ planId: 'team' })
      .expect(201);
    const payment = checkout.body as PaymentCheckoutView;
    expect(payment).toMatchObject({ amount, authority: String(trackId), currency: 'IRR' });
    await t
      .http()
      .post(endpoint)
      .set(bearer(owner))
      .set('Idempotency-Key', key)
      .send({ planId: 'team' })
      .expect(201, checkout.body);
    expect(request).toHaveBeenCalledTimes(1);

    const callback = new URL(callbackUrl);
    callback.searchParams.set('trackId', String(trackId));
    callback.searchParams.set('success', '0');
    callback.searchParams.set('status', '2');
    const callbackPath = () => callback.pathname + callback.search;
    await t.http().get(callbackPath()).expect(200, { status: 'pending' });
    callback.searchParams.set('success', '1');
    const validSignature = callback.searchParams.get('signature') ?? '';
    callback.searchParams.set('signature', '0'.repeat(64));
    await t.http().get(callbackPath()).expect(404);
    callback.searchParams.set('signature', validSignature);
    await t
      .http()
      .post(`/api/v1/workspaces/${otherWorkspace.id}/billing/payments/${payment.transactionId}/verify`)
      .set(bearer(outsider))
      .expect(404);
    expect(request).toHaveBeenCalledTimes(1);

    await t.http().get(callbackPath()).expect(422);
    const plan = async () =>
      (
        await t.admin.query<{ plan_id: string }>('select plan_id from workspaces where id = $1', [
          workspace.id,
        ])
      ).rows[0]?.plan_id;
    expect(await plan()).toBe('free');

    responseAmount = amount;
    if (!sandbox) {
      await t.http().get(callbackPath()).expect(422);
      refNumber = 8321;
    }
    await Promise.all([
      t.http().get(callbackPath()).expect(200, { status: 'success' }),
      t.http().get(callbackPath()).expect(200, { status: 'success' }),
    ]);
    const gatewayCalls = request.mock.calls.length;
    await t
      .http()
      .post(`${endpoint}/${payment.transactionId}/verify`)
      .set(bearer(owner))
      .expect(200, { status: 'success' });
    expect(request).toHaveBeenCalledTimes(gatewayCalls);
    expect(await plan()).toBe(sandbox ? 'free' : 'team');

    const settled = await t.admin.query(
      'select status, ref_id, verified_at from payment_transactions where id = $1',
      [payment.transactionId],
    );
    expect(settled.rows).toEqual([
      { status: 'success', ref_id: sandbox ? `sandbox:${trackId}` : '8321', verified_at: expect.any(Date) },
    ]);
    expect((await t.appPool.query('select id from payment_transactions')).rows).toEqual([]);
    const audits = await t.admin.query<{ action: string }>(
      'select action from audit_logs where resource_id = $1 order by action',
      [payment.transactionId],
    );
    expect(audits.rows.map(({ action }) => action)).toEqual([
      'billing.payment.create',
      'billing.payment.settle',
    ]);

    // A tenant's normal purge must preserve accounting history and still delete the workspace.
    const client = await t.appPool.connect();
    try {
      await client.query('begin');
      await client.query("select set_config('app.workspace_id', $1, true)", [workspace.id]);
      await client.query('delete from workspaces where id = $1', [workspace.id]);
      await client.query('commit');
    } finally {
      client.release();
    }
    const retained = await t.admin.query('select workspace_id from payment_transactions where id = $1', [
      payment.transactionId,
    ]);
    expect(retained.rows).toEqual([{ workspace_id: null }]);
  });
});
