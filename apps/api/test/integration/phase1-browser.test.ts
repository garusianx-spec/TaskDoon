import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright-core';
import { SmsService, SmsUnavailableError } from '../../src/platform/sms/sms.js';
import { InvitationSmsProcessor } from '../../src/platform/sms/invitation-sms-processor.js';
import {
  addMember,
  bearer,
  createTestApp,
  idempotencyKey,
  invitationToken,
  lastCode,
  localForm,
  ownerWithWorkspace,
  randomPhone,
  signIn,
  type Session,
  type TestApp,
} from './harness.js';
import { createProject, createTask, expectStatus, wsPath } from './work-helpers.js';
import { sendRest } from './chat-helpers.js';

// Opt-in: uses only the disposable integration database, an isolated Next process, and Chromium.
describe.skipIf(process.env.PHASE1_BROWSER !== '1')('Phase 1 browser / real local API', () => {
  let t: TestApp;
  let owner: Session;
  let workspaceId: string;
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;
  let web: ChildProcess;
  const base = 'http://127.0.0.1:3139';
  const screenshots =
    process.env.PHASE1_SCREENSHOT_DIR ??
    fileURLToPath(new URL('../../../../docs/phase1/screenshots/', import.meta.url));
  const pageErrors: string[] = [];

  beforeAll(async () => {
    console.info('Phase 1 browser: starting disposable API');
    t = await createTestApp({ COOKIE_SECURE: 'false', PUBLIC_WEB_ORIGIN: base });
    ({ owner } = await ownerWithWorkspace(t, 'فضای نخست آزمایش'));
    const second = await t
      .http()
      .post('/api/v1/workspaces')
      .set(bearer(owner))
      .set('Idempotency-Key', idempotencyKey())
      .send({ name: 'فضای فعال آزمایش' });
    expect(second.status).toBe(201);
    workspaceId = second.body.id;
    console.info('Phase 1 browser: starting isolated Next server');
    const cwd = fileURLToPath(new URL('../../../web/', import.meta.url));
    web = spawn(
      process.execPath,
      [
        fileURLToPath(new URL('../../../../node_modules/next/dist/bin/next', import.meta.url)),
        'dev',
        '--hostname',
        '127.0.0.1',
        '--port',
        '3139',
      ],
      {
        cwd,
        env: {
          ...process.env,
          TASKIN_API_ORIGIN: t.baseUrl,
          NEXT_PUBLIC_DATA_SOURCE: 'api',
          NEXT_TELEMETRY_DISABLED: '1',
        },
        stdio: 'ignore',
      },
    );
    await vi.waitFor(
      async () => {
        expect((await fetch(`${base}/more`)).ok).toBe(true);
      },
      { timeout: 150_000, interval: 1000 },
    );
    console.info('Phase 1 browser: Next server ready');
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
      headless: true,
    });
    context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fa-IR' });
    await context.addCookies(
      owner.cookies.split('; ').map((pair) => {
        const split = pair.indexOf('=');
        const name = pair.slice(0, split);
        return {
          name,
          value: pair.slice(split + 1),
          domain: '127.0.0.1',
          path: name.endsWith('_rt') ? '/api/v1/auth' : '/',
          httpOnly: name.endsWith('_rt'),
          sameSite: 'Strict' as const,
        };
      }),
    );
    await context.addInitScript((id: string) => {
      if (!localStorage.getItem('taskin.workspace')) localStorage.setItem('taskin.workspace', id);
    }, workspaceId);
    await context.addInitScript(`
      window.__phase1SignInFlashed = false;
      new MutationObserver(() => {
        if (document.querySelector('input[type="tel"][name="phone"]')) window.__phase1SignInFlashed = true;
      }).observe(document, { childList: true, subtree: true });
    `);
    page = await context.newPage();
    page.on('pageerror', (error) => pageErrors.push(error.name));
    page.setDefaultTimeout(30_000);
    await mkdir(screenshots, { recursive: true });
  }, 180_000);
  afterAll(async () => {
    await browser?.close();
    web?.kill();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await t?.close();
  });

  const ready = async () => {
    await page.getByRole('heading', { name: 'بیشتر', exact: true }).waitFor();
  };
  const capture = async (name: string) => {
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.locator('html').getAttribute('dir')).toBe('rtl');
      expect(await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true);
      const alert = page.getByRole('dialog').getByRole('alert').last();
      if (await alert.isVisible()) await alert.scrollIntoViewIfNeeded();
      const dialog = page.getByRole('dialog');
      const surface = (await dialog.isVisible()) ? dialog : page;
      await page.screenshot({
        path: `${screenshots}/${name}-${width}.png`,
        fullPage: true,
        animations: 'disabled',
        mask: [
          surface.locator('.latin-inline:visible'),
          surface.locator('.truncate.numeric:visible'),
          surface.locator('a[href^="tel:"]:visible'),
        ],
        maskColor: '#667085',
      });
    }
  };

  it('restores /more and direct /tasks with the same workspace and no sign-in flash', async () => {
    await page.goto(`${base}/more`);
    await ready();
    expect(await page.getByRole('textbox', { name: 'شماره موبایل' }).count()).toBe(0);
    await page.route('**/api/v1/auth/refresh', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      await route.continue();
    });
    await page.reload();
    await ready();
    expect(new URL(page.url()).pathname).toBe('/more');
    expect(await page.evaluate('window.__phase1SignInFlashed')).toBe(false);
    expect(await page.evaluate('localStorage.getItem("taskin.workspace")')).toBe(workspaceId);
    await page.goto(`${base}/tasks`);
    await page.getByRole('heading', { name: 'همه وظایف', exact: true }).waitFor();
    expect(new URL(page.url()).pathname).toBe('/tasks');
    expect(await page.evaluate('window.__phase1SignInFlashed')).toBe(false);
    expect(await page.getByRole('textbox', { name: 'شماره موبایل' }).count()).toBe(0);
    expect(await page.evaluate('localStorage.getItem("taskin.workspace")')).toBe(workspaceId);
    await page.unroute('**/api/v1/auth/refresh');
  }, 120_000);

  it('shows a retry state for temporary session failure and restores the same route', async () => {
    await page.route('**/api/v1/auth/refresh', (route) =>
      route.fulfill({ status: 503, json: { code: 'SERVICE_UNAVAILABLE', status: 503 } }),
    );
    await page.goto(`${base}/more`);
    await page.getByRole('button', { name: 'تلاش دوباره', exact: true }).waitFor();
    expect(await page.getByRole('textbox', { name: 'شماره موبایل' }).count()).toBe(0);
    await capture('session-retry');
    await page.unroute('**/api/v1/auth/refresh');
    await page.getByRole('button', { name: 'تلاش دوباره', exact: true }).click();
    await ready();
    expect(new URL(page.url()).pathname).toBe('/more');
  }, 120_000);

  it('keeps invitation delivery feedback, validation values and retry in Persian RTL at 360/390', async () => {
    const phone = randomPhone();
    const created = await t
      .http()
      .post(`/api/v1/workspaces/${workspaceId}/invitations`)
      .set(bearer(owner))
      .set('Idempotency-Key', idempotencyKey())
      .send({ recipients: [{ address: localForm(phone), name: 'همکار نمونه' }], role: 'member' });
    expect(created.status).toBe(201);
    const invitationId = created.body.created[0].id as string;
    await page.goto(`${base}/directory`);
    await page.getByText('پیامک در صف ارسال است.', { exact: true }).first().waitFor();
    await capture('sms-queued');
    const sms = t.app.get(SmsService);
    const original = sms.send.bind(sms);
    let reject = true;
    vi.spyOn(sms, 'send').mockImplementation(async (message) => {
      if (message.template !== 'invite') return original(message);
      if (reject) throw new SmsUnavailableError(['smsir: smsir status 0']);
      return { provider: 'smsir', messageId: '101' };
    });
    await t.flushNotifications();
    await page.reload();
    await page.getByRole('button', { name: 'ارسال دوباره پیامک', exact: true }).first().waitFor();
    await capture('sms-failed');
    await page.getByRole('button', { name: 'دعوت همکار', exact: true }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'ارسال دوباره پیامک', exact: true }).waitFor();
    await page.getByRole('dialog').getByRole('button', { name: 'انصراف', exact: true }).click();
    await t.admin.query(
      `update invitations set sms_attempts = jsonb_set(sms_attempts, '{0,queuedAt}', to_jsonb((now() - interval '2 minutes')::text)) where id = $1`,
      [invitationId],
    );
    reject = false;
    await page.getByRole('button', { name: 'ارسال دوباره پیامک', exact: true }).click();
    await page.getByText('پیامک در صف ارسال است.', { exact: true }).first().waitFor();
    await t.flushNotifications();
    await page.reload();
    await page.getByText('پیامک ارسال شد.', { exact: true }).first().waitFor();
    await capture('sms-accepted');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          status: 1,
          data: { messageId: 101, deliveryState: 1, deliveryDateTime: 1794528000 },
        }),
      }),
    );
    await t.app.get(InvitationSmsProcessor).report({ workspaceId, id: invitationId, attempt: 2 });
    vi.unstubAllGlobals();
    await page.reload();
    await page.getByText('پیامک تحویل شد.', { exact: true }).first().waitFor();
    await capture('sms-delivered');
    await page.getByRole('button', { name: 'دعوت همکار', exact: true }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog
      .getByRole('textbox', { name: 'ایمیل یا شماره موبایل همکاران' })
      .fill('phase1-form@example.test');
    await dialog.getByRole('textbox', { name: 'پیام شخصی (اختیاری)' }).fill('پیام آزمایشی حفظ انتخاب‌ها');
    await page.route('**/api/v1/workspaces/*/invitations', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      expect(route.request().postDataJSON().departmentId).toMatch(/^[0-9a-f-]{36}$/);
      return route.fulfill({
        status: 400,
        json: {
          code: 'VALIDATION_FAILED',
          status: 400,
          errors: [{ field: 'departmentId', message: 'unknown department' }],
        },
      });
    });
    await dialog.getByRole('button', { name: 'ارسال دعوت‌نامه', exact: true }).click();
    await dialog.getByText('دپارتمان انتخاب‌شده معتبر نیست.', { exact: false }).waitFor();
    expect(await dialog.getByRole('textbox', { name: 'پیام شخصی (اختیاری)' }).inputValue()).toBe(
      'پیام آزمایشی حفظ انتخاب‌ها',
    );
    await capture('invitation-validation');
    await page.unroute('**/api/v1/workspaces/*/invitations');
    await dialog.getByRole('button', { name: 'ارسال دعوت‌نامه', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    expect(pageErrors).toEqual([]);
  }, 180_000);

  it('personalizes an invitation from the form and accepts path and legacy links through sign-in', async () => {
    vi.restoreAllMocks();
    for (const legacy of [false, true]) {
      const phone = randomPhone();
      await page.goto(`${base}/directory`);
      await page.getByRole('button', { name: 'دعوت همکار', exact: true }).first().click();
      const dialog = page.getByRole('dialog', { name: 'دعوت همکار', exact: true });
      await dialog.getByRole('textbox', { name: 'ایمیل یا شماره موبایل همکاران' }).fill(localForm(phone));
      await dialog.getByRole('textbox', { name: 'ایمیل یا شماره موبایل همکاران' }).press('Enter');
      await dialog.getByRole('textbox', { name: /نام دعوت‌شونده برای/ }).fill('همکار نمونه');
      await dialog.getByRole('button', { name: 'ارسال دعوت‌نامه', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      await t.flushNotifications();
      const message = [...t.sms.sent].reverse().find((sms) => sms.to === phone && sms.template === 'invite')!;
      expect(message.tokens.name).toBe('همکار نمونه');
      expect(message.text).toContain('همکار نمونه عزیز،');
      const canonical = new URL(message.tokens.link!);
      expect(canonical.pathname).toMatch(/^\/invite\/[A-Za-z0-9_-]+$/);
      const destination = legacy
        ? `/invite?token=${invitationToken(canonical.toString())}`
        : canonical.pathname;
      const guestContext = await browser.newContext({
        viewport: { width: 390, height: 844 },
        locale: 'fa-IR',
      });
      try {
        const guest = await guestContext.newPage();
        guest.on('pageerror', (error) => pageErrors.push(error.name));
        const response = await guest.goto(`${base}${destination}`);
        expect(response?.status()).toBe(200);
        expect(response?.headers()['referrer-policy']).toBe('no-referrer');
        await guest.getByRole('heading', { name: 'پیوستن به فضای کاری', exact: true }).waitFor();
        await guest.reload();
        await guest.getByRole('heading', { name: 'پیوستن به فضای کاری', exact: true }).waitFor();
        await guest.getByRole('textbox', { name: 'شماره موبایل', exact: true }).fill(localForm(phone));
        await guest.getByRole('button', { name: 'دریافت کد ورود', exact: true }).click();
        await guest.getByRole('textbox', { name: 'کد ورود', exact: true }).waitFor();
        await t.flushNotifications();
        await guest.getByRole('textbox', { name: 'کد ورود', exact: true }).fill(lastCode(t, phone));
        await guest.getByRole('button', { name: 'ورود', exact: true }).click();
        await guest.getByRole('textbox', { name: 'نام و نام خانوادگی', exact: true }).fill('همکار نمونه');
        await guest.getByRole('button', { name: 'ساخت حساب و ورود', exact: true }).click();
        await guest.waitForURL('**/feed');
        await guest.getByRole('heading', { name: 'امروز', exact: true }).waitFor();
        expect(await guest.evaluate('localStorage.getItem("taskin.workspace")')).toBe(workspaceId);
        const membership = await t.admin.query(
          'select m.status from workspace_members m join users u on u.id = m.user_id where m.workspace_id = $1 and u.phone = $2',
          [workspaceId, phone],
        );
        expect(membership.rows[0]?.status).toBe('active');
      } finally {
        await guestContext.close();
      }
    }
    expect(pageErrors).toEqual([]);
  }, 180_000);

  it('prelaunch: an ordinary task keeps no deadline after editing and browser reload', async () => {
    const project = await createProject(t, owner, workspaceId, { name: 'ممیزی مهلت وظیفه' });
    await page.goto(`${base}/projects/${project.id}`);
    await page.getByRole('heading', { name: project.name, exact: true }).waitFor();
    await page.getByRole('button', { name: 'ایجاد سریع', exact: true }).click();
    await page.getByRole('menuitem', { name: /^وظیفه جدید/ }).click();
    const composer = page.getByRole('dialog', { name: 'تعریف وظیفه جدید', exact: true });
    expect(
      await composer.getByRole('button', { name: 'انتخاب مهلت انجام', exact: true }).innerText(),
    ).toContain('بدون مهلت');
    await composer.getByRole('textbox', { name: 'عنوان وظیفه', exact: true }).fill('ممیزی بدون انتخاب مهلت');
    const confirmed = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `${wsPath(workspaceId)}/tasks` &&
        response.ok(),
    );
    await composer.getByRole('button', { name: 'ایجاد وظیفه', exact: true }).click();
    const created = await (await confirmed).json();
    expect(created.dueDate).toBeNull();
    await composer.waitFor({ state: 'hidden' });
    const details = page.getByRole('dialog', { name: 'جزئیات وظیفه', exact: true });
    expect(
      await details.getByRole('button', { name: 'انتخاب مهلت انجام', exact: true }).innerText(),
    ).toContain('بدون مهلت');
    await details.getByRole('textbox', { name: 'عنوان وظیفه', exact: true }).fill('ممیزی مهلت پس از ویرایش');
    await details.getByRole('button', { name: 'ذخیره تغییرات', exact: true }).click();
    await details.waitFor({ state: 'hidden' });
    const edited = await t
      .http()
      .get(`${wsPath(workspaceId)}/tasks/${created.id}`)
      .set(bearer(owner));
    expectStatus(edited, 200);
    expect(edited.body).toMatchObject({ title: 'ممیزی مهلت پس از ویرایش', dueDate: null });
    await page.reload();
    await page.getByRole('main').getByText('ممیزی مهلت پس از ویرایش', { exact: true }).click();
    expect(
      await details.getByRole('button', { name: 'انتخاب مهلت انجام', exact: true }).innerText(),
    ).toContain('بدون مهلت');
    const read = await t
      .http()
      .get(`${wsPath(workspaceId)}/tasks/${created.id}`)
      .set(bearer(owner));
    expectStatus(read, 200);
    expect(read.body.dueDate).toBeNull();
    const calendar = await t
      .http()
      .get(`${wsPath(workspaceId)}/calendar?from=${created.startDate}&to=${created.startDate}`)
      .set(bearer(owner));
    expectStatus(calendar, 200);
    expect(calendar.body.deadlines.some((entry: { taskId: string }) => entry.taskId === created.id)).toBe(
      false,
    );
    await details.getByRole('button', { name: 'انصراف', exact: true }).click();
    expect(pageErrors).toEqual([]);
  }, 120_000);

  it('prelaunch: My Tasks excludes unassigned and other members across project navigation and reload', async () => {
    const member = await addMember(t, owner, workspaceId, 'member');
    const first = await createProject(t, owner, workspaceId, {
      name: 'ممیزی دامنه اول',
      memberIds: [member.userId],
    });
    const second = await createProject(t, owner, workspaceId, {
      name: 'ممیزی دامنه دوم',
      memberIds: [member.userId],
    });
    const mine = await createTask(t, owner, workspaceId, {
      projectId: first.id,
      title: 'ممیزی کار شخصی اول',
      assigneeIds: [owner.userId],
    });
    const across = await createTask(t, owner, workspaceId, {
      projectId: second.id,
      title: 'ممیزی کار شخصی دوم',
      assigneeIds: [owner.userId],
    });
    const other = await createTask(t, owner, workspaceId, {
      projectId: first.id,
      title: 'ممیزی کار عضو دیگر',
      assigneeIds: [member.userId],
    });
    const unassigned = await createTask(t, owner, workspaceId, {
      projectId: first.id,
      title: 'ممیزی کار بدون مسئول',
      assigneeIds: [],
    });
    await page.goto(`${base}/projects/${first.id}`);
    const main = page.getByRole('main');
    await main.getByRole('heading', { name: unassigned.title, exact: true }).waitFor();
    await main.getByRole('heading', { name: other.title, exact: true }).waitFor();
    const personal = page
      .getByRole('navigation', { name: 'ناوبری پایین' })
      .getByRole('link', { name: 'کارهای من', exact: true });
    await personal.click();
    await page.waitForURL('**/tasks/mine');
    for (const reload of [false, true]) {
      if (reload) await page.reload();
      await main.getByText(mine.title, { exact: true }).waitFor();
      await main.getByText(across.title, { exact: true }).waitFor();
      expect(await main.getByText(other.title, { exact: true }).count()).toBe(0);
      expect(await main.getByText(unassigned.title, { exact: true }).count()).toBe(0);
      expect(await main.getByText('۲ وظیفهٔ ارجاع‌شده به من در نتایج', { exact: true }).count()).toBe(1);
      expect(await personal.getAttribute('aria-current')).toBe('page');
    }
    expect(pageErrors).toEqual([]);
  }, 120_000);

  it('prelaunch remaining: Projects and More navigation stay direct on mobile', async () => {
    const project = await createProject(t, owner, workspaceId, { name: 'ممیزی دسترسی پروژه' });
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${base}/projects`);
      const main = page.getByRole('main');
      await main.getByRole('link', { name: project.name, exact: true }).waitFor();
      expect(await main.getByRole('button', { name: 'پروژه جدید', exact: true }).isVisible()).toBe(true);
      await main.getByRole('button', { name: 'آرشیو / سطل زباله', exact: true }).click();
      await page.getByRole('dialog', { name: 'آرشیو / سطل زباله', exact: true }).waitFor();
      await page.keyboard.press('Escape');
      await page
        .getByRole('navigation', { name: 'ناوبری پایین' })
        .getByRole('link', { name: 'بیشتر', exact: true })
        .click();
      const more = main.getByRole('navigation', { name: 'تنظیمات بیشتر', exact: true });
      await more.waitFor();
      expect(await more.getByRole('link').allTextContents()).toEqual([
        'تقویم',
        'یادداشت‌ها',
        'اعضا',
        'حساب من',
        'تنظیمات فضای کاری',
      ]);
      const bottom = (await page.getByRole('navigation', { name: 'ناوبری پایین' }).boundingBox())!.y;
      for (const row of await more.getByRole('link').all()) {
        const box = (await row.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.y + box.height).toBeLessThanOrEqual(bottom);
      }
      expect(await main.getByRole('radiogroup').count()).toBe(0);
      await page.screenshot({ path: `${screenshots}/remaining-more-${width}.png`, animations: 'disabled' });
      await more.getByRole('link', { name: 'حساب من', exact: true }).click();
      await main.getByRole('link', { name: 'ظاهر شخصی', exact: true }).click();
      await main.getByRole('radio', { name: 'تیره', exact: true }).click();
      expect(await page.locator('html').getAttribute('data-theme')).toBe('dark');
      await main.getByRole('radio', { name: 'روشن', exact: true }).click();
      expect(await page.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);
    }
    expect(pageErrors).toEqual([]);
  }, 120_000);

  it('prelaunch remaining: calendar and task-detail touch targets meet 44px', async () => {
    const project = await createProject(t, owner, workspaceId, { name: 'ممیزی کنترل لمسی' });
    const task = await createTask(t, owner, workspaceId, {
      projectId: project.id,
      title: 'رویداد ممیزی لمس',
    });
    const dated = await t
      .http()
      .patch(`${wsPath(workspaceId)}/tasks/${task.id}`)
      .set(bearer(owner))
      .set('If-Match', `"${task.version}"`)
      .send({ dueDate: task.startDate });
    expectStatus(dated, 200);
    const target = async (control: Locator) => {
      await control.scrollIntoViewIfNeeded();
      const box = (await control.boundingBox())!;
      expect
        .soft(box.width, (await control.getAttribute('aria-label')) ?? (await control.innerText()))
        .toBeGreaterThanOrEqual(44);
      expect
        .soft(box.height, (await control.getAttribute('aria-label')) ?? (await control.innerText()))
        .toBeGreaterThanOrEqual(44);
    };
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${base}/calendar`);
      const main = page.getByRole('main');
      for (const name of ['ماه قبل', 'ماه بعد', 'امروز', 'رویداد جدید'])
        await target(main.getByRole('button', { name, exact: true }));
      const events = main.getByRole('button', { name: /۱ مورد در/ });
      await target(events);
      await events.click();
      const summary = page.getByRole('dialog', { name: /^برنامه / });
      await target(summary.getByRole('button', { name: 'وظیفه جدید', exact: true }));
      await target(summary.getByRole('button', { name: 'رویداد جدید', exact: true }));
      await summary.getByRole('button', { name: new RegExp(task.title) }).click();
      const details = page.getByRole('dialog', { name: 'جزئیات وظیفه', exact: true });
      for (const name of [
        'بستن پنل جزئیات',
        'افزودن به ستاره‌دارها',
        'انصراف',
        'ذخیره تغییرات',
        'افزودن مسئول',
        'انتخاب مهلت انجام',
      ])
        await target(details.getByRole('button', { name, exact: true }));
      await target(details.getByRole('combobox', { name: 'وضعیت وظیفه', exact: true }));
      expect(await page.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);
      await details.getByRole('button', { name: 'انصراف', exact: true }).click();
    }
    expect(pageErrors).toEqual([]);
  }, 120_000);

  it('prelaunch remaining: project deletion and restoration keep a permanent read-only chat', async () => {
    const project = await createProject(t, owner, workspaceId, { name: 'ممیزی حافظه پروژه' });
    const conversations = await t
      .http()
      .get(`${wsPath(workspaceId)}/conversations`)
      .set(bearer(owner));
    const channel = conversations.body.find((entry: { projectId: string }) => entry.projectId === project.id);
    await sendRest(t, owner, workspaceId, channel.id, { text: 'تاریخچه برای حفظ پس از بازیابی' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${base}/projects`);
    await page.getByRole('button', { name: `حذف پروژه ${project.name}`, exact: true }).click();
    const confirmation = page.getByRole('dialog', { name: `حذف پروژه «${project.name}»`, exact: true });
    await confirmation
      .getByText('گفتگوی پروژه برای همیشه در بخش «بایگانی» به‌صورت فقط‌خواندنی نگهداری می‌شود.', {
        exact: true,
      })
      .waitFor();
    await confirmation.getByRole('button', { name: 'انتقال به سطل زباله', exact: true }).click();
    await confirmation.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'آرشیو / سطل زباله', exact: true }).click();
    const trash = page.getByRole('dialog', { name: 'آرشیو / سطل زباله', exact: true });
    await trash.getByRole('button', { name: `بازیابی ${project.name}`, exact: true }).click();
    await vi.waitFor(async () =>
      expect(await trash.getByRole('button', { name: `بازیابی ${project.name}`, exact: true }).count()).toBe(
        0,
      ),
    );
    await page.keyboard.press('Escape');
    await page
      .getByRole('navigation', { name: 'ناوبری پایین' })
      .getByRole('link', { name: 'گفت‌وگوها', exact: true })
      .click();
    await page.getByRole('button', { name: 'بایگانی', exact: true }).click();
    await page
      .getByRole('button', { name: new RegExp(`^${project.name}`) })
      .first()
      .click();
    await page.getByText('تاریخچه برای حفظ پس از بازیابی', { exact: true }).waitFor();
    expect(
      await page.getByRole('textbox', { name: `نوشتن پیام در ${project.name}`, exact: true }).count(),
    ).toBe(0);
    const read = await t
      .http()
      .get(`${wsPath(workspaceId)}/conversations/${channel.id}`)
      .set(bearer(owner));
    expectStatus(read, 200);
    expect(read.body.archived).toBe(true);
    await page.getByRole('button', { name: 'بازگشت به فهرست گفتگوها', exact: true }).click();
    await page.getByRole('button', { name: 'حذف دائمی گفتگوی بایگانی‌شده', exact: true }).click();
    const manualDelete = page.getByRole('dialog', { name: 'حذف دائمی گفتگوی بایگانی‌شده', exact: true });
    await manualDelete.getByRole('button', { name: 'حذف دائمی', exact: true }).click();
    await manualDelete.getByText('نام گفتگو را دقیق وارد کنید.', { exact: true }).waitFor();
    await manualDelete.getByRole('textbox', { name: 'نام گفتگو برای تأیید', exact: true }).fill(project.name);
    await manualDelete.getByRole('button', { name: 'حذف دائمی', exact: true }).click();
    await manualDelete.waitFor({ state: 'hidden' });
    expectStatus(
      await t
        .http()
        .get(`${wsPath(workspaceId)}/conversations/${channel.id}`)
        .set(bearer(owner)),
      404,
    );
    expect(pageErrors).toEqual([]);
  }, 120_000);

  it('uses the existing sign-in flow after the real server confirms session expiry', async () => {
    const expired = await signIn(t);
    await t.admin.query(
      `update auth_sessions set idle_expires_at = now() - interval '1 minute', absolute_expires_at = now() - interval '1 minute' where id = $1`,
      [expired.sessionId],
    );
    const expiredContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: 'fa-IR',
    });
    try {
      await expiredContext.addCookies(
        expired.cookies.split('; ').map((pair) => {
          const split = pair.indexOf('=');
          const name = pair.slice(0, split);
          return {
            name,
            value: pair.slice(split + 1),
            domain: '127.0.0.1',
            path: name.endsWith('_rt') ? '/api/v1/auth' : '/',
            httpOnly: name.endsWith('_rt'),
          };
        }),
      );
      const expiredPage = await expiredContext.newPage();
      const refusal = expiredPage.waitForResponse(
        (response) => response.url().endsWith('/api/v1/auth/refresh') && response.status() === 401,
      );
      await expiredPage.goto(`${base}/tasks`);
      expect((await (await refusal).json()).code).toBe('SESSION_REVOKED');
      await expiredPage.getByRole('textbox', { name: 'شماره موبایل' }).waitFor();
      await expiredPage.reload();
      await expiredPage.getByRole('textbox', { name: 'شماره موبایل' }).waitFor();
      const row = await t.admin.query(`select revoke_reason from auth_sessions where id = $1`, [
        expired.sessionId,
      ]);
      expect(row.rows[0]?.revoke_reason).toBe('expired');
    } finally {
      await expiredContext.close();
    }
  }, 120_000);

  it('explicit sign-out and confirmed revoked session stay in the existing sign-in flow after refresh', async () => {
    await page.goto(`${base}/more`);
    await ready();
    await page.getByRole('link', { name: 'حساب من', exact: true }).click();
    await page.getByRole('button', { name: 'خروج از حساب کاربری', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'خروج از حساب', exact: true }).click();
    await page.getByRole('textbox', { name: 'شماره موبایل' }).waitFor();
    await page.reload();
    await page.getByRole('textbox', { name: 'شماره موبایل' }).waitFor();
    const revokedContext = await browser.newContext();
    await revokedContext.addCookies(
      owner.cookies.split('; ').map((pair) => {
        const split = pair.indexOf('=');
        const name = pair.slice(0, split);
        return {
          name,
          value: pair.slice(split + 1),
          domain: '127.0.0.1',
          path: name.endsWith('_rt') ? '/api/v1/auth' : '/',
          httpOnly: name.endsWith('_rt'),
        };
      }),
    );
    const revokedPage = await revokedContext.newPage();
    await revokedPage.goto(`${base}/tasks`);
    await revokedPage.getByRole('textbox', { name: 'شماره موبایل' }).waitFor();
    await revokedContext.close();
  }, 120_000);
});
