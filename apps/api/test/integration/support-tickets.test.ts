import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SupportTicketBody } from '@taskin/contracts';
import {
  bearer,
  createTestApp,
  idempotencyKey,
  randomPhone,
  signIn,
  type Session,
  type TestApp,
  withAdminPassword,
} from './harness.js';
import { expectStatus } from './work-helpers.js';

const path = '/api/v1/support/tickets';
const adminPath = '/api/v1/admin/support/tickets';
const attachment = {
  filename: 'نمونه.png',
  mediaType: 'image/png',
  data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
} as const;
const ticket: SupportTicketBody = {
  subject: 'خطا در نمایش گزارش',
  category: 'technical',
  priority: 'high',
  message: 'گزارش ماهانه برای من باز نمی‌شود.',
  attachment,
};

describe('Support tickets', () => {
  let t: TestApp;
  let requester: Session;
  let another: Session;
  let admin: Session;
  let operator: Session;
  const csrf = (session: Session) => ({
    ...bearer(session),
    Cookie: session.cookies,
    'X-CSRF-Token': session.csrf,
    Origin: 'https://app.taskin.test',
  });

  function create(body: object, key = idempotencyKey()) {
    return t.http().post(path).set(bearer(requester)).set('Idempotency-Key', key).send(body);
  }

  beforeAll(async () => {
    t = await createTestApp();
    requester = await signIn(t, randomPhone(), 'درخواست‌کننده');
    another = await signIn(t, randomPhone(), 'کاربر دیگر');
    admin = await withAdminPassword(t, await signIn(t, randomPhone(), 'مدیر پشتیبانی'));
    operator = await withAdminPassword(t, await signIn(t, randomPhone(), 'اپراتور'));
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

  it('validates input and real attachment type without creating a partial ticket', async () => {
    expectStatus(await t.http().get(path), 401);
    expectStatus(await t.http().get(path).set(bearer(requester)).query({ page: 0 }), 400);
    expectStatus(await create({ ...ticket, subject: '  ' }), 400);
    expectStatus(await create({ ...ticket, message: '  ' }), 400);
    expectStatus(await create({ ...ticket, category: 'invalid' }), 400);
    expectStatus(
      await create({ ...ticket, attachment: { ...attachment, mediaType: 'application/pdf' } }),
      400,
    );
    expectStatus(await create({ ...ticket, attachment: { ...attachment, data: 'ZmFrZQ==' } }), 400);
    expect((await t.http().get(path).set(bearer(requester))).body).toEqual({ items: [], hasMore: false });
  });

  it('keeps tickets and attachments private and supports the full lifecycle with staff', async () => {
    const key = idempotencyKey();
    const created = await create(ticket, key);
    expectStatus(created, 201);
    const id = created.body.id as string;
    const url = `${path}/${id}`;
    const staffUrl = `${adminPath}/${id}`;
    const replay = await create(ticket, key);
    expectStatus(replay, 201);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(replay.body.id).toBe(id);
    expect(created.body).toMatchObject({
      number: expect.any(Number),
      status: 'open',
      attachment: { filename: attachment.filename, mediaType: attachment.mediaType },
      messages: [{ author: 'requester', message: ticket.message }],
    });
    expect(created.body.attachment).not.toHaveProperty('data');
    const list = await t.http().get(path).set(bearer(requester));
    expect(list.body.items.map((row: { id: string }) => row.id)).toEqual([id]);
    expect(list.body.items[0]).not.toHaveProperty('messages');
    expect((await t.http().get(path).set(bearer(another))).body.items).toEqual([]);
    expectStatus(await t.http().get(url).set(bearer(another)), 404);
    expectStatus(await t.http().get(`${url}/attachment`).set(bearer(another)), 404);
    expectStatus(await t.http().post(`${url}/close`).set(bearer(another)), 404);
    expectStatus(await t.http().get(staffUrl).set(bearer(operator)), 403);
    expectStatus(await t.http().get(staffUrl).set(bearer(another)), 404);
    for (const [fileUrl, session] of [
      [url, requester],
      [staffUrl, admin],
    ] as const) {
      const file = await t.http().get(`${fileUrl}/attachment`).set(bearer(session));
      expectStatus(file, 200);
      expect(file.headers['cache-control']).toBe('no-store');
      expect(file.body).toEqual(attachment);
    }
    const beforeReview = await t.http().get(adminPath).set(bearer(admin));
    expectStatus(beforeReview, 200);
    expect(beforeReview.body.items).toHaveLength(1);
    expectStatus(
      await t.http().patch(`${staffUrl}/status`).set(bearer(admin)).send({ status: 'reviewing' }),
      403,
    );
    const review = await t.http().patch(`${staffUrl}/status`).set(csrf(admin)).send({ status: 'reviewing' });
    expectStatus(review, 200);
    expect(review.body.status).toBe('reviewing');
    const answerKey = idempotencyKey();
    const answerRequest = () =>
      t
        .http()
        .post(`${staffUrl}/replies`)
        .set(csrf(admin))
        .set('Idempotency-Key', answerKey)
        .send({ message: 'بررسی شد.' });
    const answer = await answerRequest();
    expectStatus(answer, 201);
    expect(answer.body.status).toBe('answered');
    expect((await answerRequest()).headers['idempotent-replayed']).toBe('true');
    const reply = (message: string, key: string) =>
      t.http().post(`${url}/replies`).set(bearer(requester)).set('Idempotency-Key', key).send({ message });
    const replyKey = idempotencyKey();
    const followup = await reply('ممنون، گزارش باز شد.', replyKey);
    expectStatus(followup, 201);
    expect(followup.body.status).toBe('open');
    expectStatus(await reply('ممنون، گزارش باز شد.', replyKey), 201);
    const final = await t.http().post(`${url}/close`).set(bearer(requester));
    expectStatus(final, 200);
    expect(final.body.status).toBe('closed');
    expect(final.body.messages.map((row: { author: string }) => row.author)).toEqual([
      'requester',
      'support',
      'requester',
    ]);
    expectStatus(await reply('پاسخ پس از بستن', idempotencyKey()), 409);
    expectStatus(
      await t.http().patch(`${staffUrl}/status`).set(csrf(admin)).send({ status: 'reviewing' }),
      409,
    );
    const persisted = await t.http().get(url).set(bearer(requester));
    expectStatus(persisted, 200);
    expect(persisted.body).toEqual(final.body);
  });
});
