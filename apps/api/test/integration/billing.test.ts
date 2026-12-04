import type { PaymentCheckoutView, TeamPackageOffersView } from '@taskin/contracts';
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
    await t
      .http()
      .get(statusPath)
      .set(auth)
      .expect(200, {
        status: 'pending',
        sandbox: true,
        amount,
        currency: 'IRR',
        package: { seats: 10, cycle: 'monthly' },
      });
    await t.http().get(statusPath).set(bearer(outsider)).expect(403);
    await t
      .http()
      .get(`/api/v1/workspaces/${otherWorkspace.id}/billing/payments/${transactionId}`)
      .set(bearer(outsider))
      .expect(404);

    validPayment = true;
    await t.http().post(`${statusPath}/verify`).set(auth).expect(200, { status: 'success' });
    await t
      .http()
      .get(statusPath)
      .set(auth)
      .expect(200, {
        status: 'success',
        sandbox: true,
        amount,
        currency: 'IRR',
        package: { seats: 10, cycle: 'monthly' },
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
    expect(await plan()).toBe('free');
    await t
      .http()
      .get(`/api/v1/workspaces/${workspace.id}`)
      .set(bearer(owner))
      .expect(200)
      .expect((res) => {
        expect(res.body.planId).toBe(sandbox ? 'free' : 'team');
        if (!sandbox) expect(res.body.limits.maxMembers).toBe(10);
      });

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
  it('charges each catalog price and queues paid terms without overlapping or granting the future quota', async () => {
    const t = await createTestApp({
      ZIBAL_MERCHANT_ID: merchant,
      ZIBAL_SANDBOX: 'false',
      ZIBAL_API_BASE_URL: gateway,
      PAYMENT_PLAN_PRICES_RIAL: JSON.stringify({ team: 1 }),
    });
    app = t;
    const { owner, workspace } = await ownerWithWorkspace(t);
    const auth = bearer(owner);
    const workspacePath = `/api/v1/workspaces/${workspace.id}`;
    const billing = `${workspacePath}/billing`;
    const payments = `${billing}/payments`;
    const byTrack = new Map<number, number>();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body)) as { amount?: number; trackId?: number };
        if (url === gateway + '/v1/request' && body.amount) {
          const authority = trackId + byTrack.size;
          byTrack.set(authority, body.amount);
          return Response.json({ result: 100, trackId: authority });
        }
        expect(url).toBe(gateway + '/v1/verify');
        return Response.json({
          result: 100,
          status: 1,
          amount: byTrack.get(body.trackId!),
          refNumber: body.trackId,
        });
      }),
    );
    const quotes = (await t.http().get(`${billing}/offers`).set(auth).expect(200))
      .body as TeamPackageOffersView;
    expect(quotes.terms).toEqual([]);
    expect(quotes.offers.map(({ seats, cycle, amount }) => [seats, cycle, amount])).toEqual([
      [10, 'monthly', 3_500_000],
      [10, 'yearly', 35_000_000],
      [20, 'monthly', 5_900_000],
      [20, 'yearly', 59_000_000],
      [50, 'monthly', 11_900_000],
      [50, 'yearly', 119_000_000],
      [100, 'monthly', 23_900_000],
      [100, 'yearly', 239_000_000],
    ]);

    const checkout = (body: object) =>
      t.http().post(payments).set(auth).set('Idempotency-Key', idempotencyKey()).send(body);
    await checkout({ planId: 'team', seats: 20 }).expect(400);
    await checkout({ planId: 'team', seats: 11, cycle: 'yearly' }).expect(400);
    await checkout({
      planId: 'team',
      seats: 20,
      cycle: 'yearly',
      expectedAmount: 5_900_000,
      expectedSandbox: false,
    }).expect(409);
    expect(byTrack.size).toBe(0);
    const ids = [];
    for (const offer of quotes.offers) {
      const response = await checkout({
        planId: 'team',
        seats: offer.seats,
        cycle: offer.cycle,
        expectedAmount: offer.amount,
        expectedSandbox: false,
      }).expect(201);
      const payment = response.body as PaymentCheckoutView;
      expect(byTrack.get(Number(payment.authority))).toBe(offer.amount);
      expect(payment.amount).toBe(offer.amount);
      ids.push(payment.transactionId);
    }
    const verify = (id: string) =>
      t.http().post(`${payments}/${id}/verify`).set(auth).expect(200, { status: 'success' });
    const first = ids[3]!;
    await verify(first);
    await Promise.all([verify(first), verify(ids[6]!), verify(ids[7]!)]);
    const term = (await t.http().get(`${payments}/${first}`).set(auth).expect(200)).body.term;
    expect(term).toMatchObject({ seats: 20, cycle: 'yearly' });
    const durationDays = (Date.parse(term.periodEnd) - Date.parse(term.periodStart)) / 86_400_000;
    expect(durationDays).toBeGreaterThanOrEqual(365);
    expect(durationDays).toBeLessThanOrEqual(366);
    const scheduled = (await t.http().get(`${billing}/offers`).set(auth).expect(200))
      .body as TeamPackageOffersView;
    expect(scheduled.terms).toHaveLength(3);
    expect(scheduled.terms[0]).toEqual(term);
    expect(scheduled.terms[1]?.periodStart).toBe(term.periodEnd);
    expect(scheduled.terms[2]?.periodStart).toBe(scheduled.terms[1]?.periodEnd);
    const readWorkspace = async () => (await t.http().get(workspacePath).set(auth).expect(200)).body;
    expect(await readWorkspace()).toMatchObject({
      planId: 'team',
      limits: { maxMembers: 20, storageBytes: 10 * 1024 ** 3 },
    });
    await t.admin.query(
      "update payment_transactions set period_start = now() - interval '1 year', period_end = now() - interval '1 second' where id = $1",
      [first],
    );
    expect(await readWorkspace()).toMatchObject({ planId: 'free', limits: { maxMembers: 10 } });
  });
});
