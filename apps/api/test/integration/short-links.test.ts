import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ShortLinkView } from '@taskin/contracts';
import {
  bearer,
  createTestApp,
  randomPhone,
  signIn,
  type Session,
  type TestApp,
  withAdminPassword,
} from './harness.js';
import { expectStatus } from './work-helpers.js';

const adminPath = '/api/v1/admin/short-links';
const publicPath = '/api/v1/public/short-links';
const targetUrl = 'https://example.test/guide?campaign=summer#intro';

describe('Short links', () => {
  let t: TestApp;
  let admin: Session;
  let adminWithoutStepUp: Session;
  let member: Session;
  let operator: Session;
  const csrf = (session = admin) => ({
    ...bearer(session),
    Cookie: session.cookies,
    'X-CSRF-Token': session.csrf,
    Origin: 'https://app.taskin.test',
  });

  async function create(body: object): Promise<ShortLinkView> {
    const response = await t.http().post(adminPath).set(csrf()).send(body);
    expectStatus(response, 201);
    return response.body as ShortLinkView;
  }

  beforeAll(async () => {
    t = await createTestApp();
    adminWithoutStepUp = await signIn(t, randomPhone(), 'مدیر لینک‌ها');
    member = await signIn(t, randomPhone(), 'عضو عادی');
    const operatorWithoutStepUp = await signIn(t, randomPhone(), 'اپراتور');
    admin = await withAdminPassword(t, adminWithoutStepUp);
    operator = await withAdminPassword(t, operatorWithoutStepUp);
    await t.admin.query(
      "update users set is_platform_admin = true, platform_admin_role = 'ADMIN' where id = $1",
      [admin.userId],
    );
    await t.admin.query(
      "update users set is_platform_admin = true, platform_admin_role = 'OPERATOR' where id = $1",
      [operator.userId],
    );
  });

  afterAll(async () => {
    await t?.close();
  });

  it('requires an authorized administrator, recent step-up and CSRF on mutations', async () => {
    expectStatus(await t.http().get(adminPath), 401);
    expectStatus(await t.http().get(adminPath).set(bearer(member)), 404);
    const stale = await t.http().get(adminPath).set(bearer(adminWithoutStepUp));
    expectStatus(stale, 401);
    expect(stale.body.code).toBe('STEP_UP_REQUIRED');
    expectStatus(await t.http().get(adminPath).set(bearer(operator)), 403);
    expectStatus(await t.http().post(adminPath).set(csrf(operator)).send({ targetUrl }), 403);
    expectStatus(await t.http().post(adminPath).set(bearer(admin)).send({ targetUrl }), 403);
  });

  it('creates, searches, edits, toggles, deletes and audits a short link', async () => {
    const item = await create({
      targetUrl,
      code: 'campaign-guide',
      title: 'راهنمای کمپین',
      description: 'آزمایشی',
    });
    expect(item).toMatchObject({
      code: 'campaign-guide',
      targetUrl,
      createdBy: admin.userId,
      isActive: true,
      clicks: 0,
    });
    expect(new Date(item.createdAt).toISOString()).toBe(item.createdAt);

    const list = await t.http().get(adminPath).set(bearer(admin)).query({ q: 'کمپین', status: 'active' });
    expectStatus(list, 200);
    expect(list.body).toEqual({ items: [item], hasMore: false });
    expectStatus(await t.http().get(`${adminPath}/${item.id}`).set(bearer(admin)), 200);
    expectStatus(await t.http().post(adminPath).set(csrf()).send({ targetUrl, code: item.code }), 409);

    const modified = await t
      .http()
      .patch(`${adminPath}/${item.id}`)
      .set(csrf())
      .send({ title: null, targetUrl: 'https://example.test/new', isActive: false });
    expectStatus(modified, 200);
    expect(modified.body).toMatchObject({
      title: null,
      targetUrl: 'https://example.test/new',
      isActive: false,
    });
    expectStatus(await t.http().get(`${publicPath}/${item.code}`), 404);
    const inactive = await t
      .http()
      .get(adminPath)
      .set(bearer(admin))
      .query({ q: item.code, status: 'inactive' });
    expect(inactive.body.items).toHaveLength(1);

    expectStatus(await t.http().patch(`${adminPath}/${item.id}`).set(csrf()).send({ isActive: true }), 200);
    const active = await t.http().get(`${publicPath}/${item.code}`).redirects(0);
    expectStatus(active, 302);
    expect(active.headers.location).toBe('https://example.test/new');

    expectStatus(await t.http().delete(`${adminPath}/${item.id}`).set(csrf()), 204);
    expectStatus(await t.http().get(`${publicPath}/${item.code}`), 404);
    expectStatus(await t.http().get(`${adminPath}/${item.id}`).set(bearer(admin)), 404);
    const audit = await t.admin.query(
      'select action from platform_audit_logs where resource_id = $1 and admin_id = $2 order by id',
      [item.id, admin.userId],
    );
    expect(audit.rows.map((row) => row.action)).toEqual([
      'admin.short_link.create',
      'admin.short_link.update',
      'admin.short_link.update',
      'admin.short_link.delete',
    ]);
  });

  it('counts simultaneous anonymous GETs once each, keeps HEAD uncounted and prevents direct table access', async () => {
    const item = await create({ targetUrl });
    expect(item.code).toMatch(/^[a-f0-9]{12}$/);
    const path = `${publicPath}/${item.code}`;
    const head = await t.http().head(path);
    expectStatus(head, 302);
    expect(head.headers.location).toBe(targetUrl);
    const redirects = await Promise.all(Array.from({ length: 8 }, () => t.http().get(path).redirects(0)));
    for (const response of redirects) {
      expectStatus(response, 302);
      expect(response.headers).toMatchObject({
        location: targetUrl,
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
      });
    }
    const current = await t.http().get(`${adminPath}/${item.id}`).set(bearer(admin));
    expect(current.body.clicks).toBe(8);
    const hidden = await t.appPool.query('select id from short_links where id = $1', [item.id]);
    expect(hidden.rows).toHaveLength(0);
    const denied = await t.appPool.query('update short_links set is_active = false where id = $1', [item.id]);
    expect(denied.rowCount).toBe(0);
  });

  it('rejects invalid URLs, codes, protected fields, and malformed filters', async () => {
    for (const body of [
      { targetUrl: 'javascript:alert(1)' },
      { targetUrl: '//example.test' },
      { targetUrl: 'https://user:pass@example.test' },
      { targetUrl, code: 'Not Valid' },
      { targetUrl, clicks: 999 },
      { targetUrl, createdBy: member.userId },
    ])
      expectStatus(await t.http().post(adminPath).set(csrf()).send(body), 400);
    expectStatus(await t.http().get(adminPath).set(bearer(admin)).query({ page: 0 }), 400);
    expectStatus(await t.http().get(adminPath).set(bearer(admin)).query({ status: 'deleted' }), 400);
    const literalWildcard = await t.http().get(adminPath).set(bearer(admin)).query({ q: '%' });
    expectStatus(literalWildcard, 200);
    expect(literalWildcard.body.items).toEqual([]);
  });
});
