'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  TEAM_PACKAGE_CYCLES,
  TEAM_PACKAGE_SEATS,
  type CreatePaymentBody,
  type PaymentCheckoutView,
  type PaymentStatusView,
  type TeamPackageCycle,
  type TeamPackageOffersView,
  type TeamPackageSeats,
} from '@taskin/contracts';
import { AppShell } from '@/components/layout/AppShell';
import { SectionBackLink } from '@/components/layout/NavigationList';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { http, isProblem, newIdempotencyKey } from '@/lib/api-client';
import { workspacePath } from '@/lib/api-routing';
import { workspaceRoutes } from '@/lib/workspace-navigation';
import { useLive, useWorkspace } from '@/store/WorkspaceProvider';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const amountFormat = new Intl.NumberFormat('fa-IR');
const periodDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  dateStyle: 'medium',
  timeZone: 'Asia/Tehran',
});
const cycleLabel = { monthly: 'ماهانه', yearly: 'سالانه' } satisfies Record<TeamPackageCycle, string>;
const seatLabel = (seats: TeamPackageSeats) => `${amountFormat.format(seats)} کاربر`;

const panel = 'space-y-4 rounded-xl border border-secondary bg-surface p-4 sm:p-5';

function amountText(amount: number, currency: 'IRR' | 'IRT'): string {
  return `${amountFormat.format(amount)} ${currency === 'IRR' ? 'ریال' : 'تومان'}`;
}

export function WorkspaceBillingScreen({
  workspaceId,
  transactionId,
  initialSeats,
  initialCycle,
}: {
  readonly workspaceId?: string;
  readonly transactionId?: string;
  readonly initialSeats: TeamPackageSeats;
  readonly initialCycle: TeamPackageCycle;
}) {
  const { activeWorkspace, currentUser, state } = useWorkspace();
  const live = useLive();
  const owned = state.workspaces.filter((workspace) => workspace.ownerId === currentUser.id);
  const preferred = owned.find((workspace) => workspace.id === (workspaceId ?? activeWorkspace.id));
  const [selectedId, setSelectedId] = useState('');
  const selected = owned.find((workspace) => workspace.id === selectedId) ?? preferred ?? owned[0];
  const returnedWorkspace = owned.find((workspace) => workspace.id === workspaceId);
  const [starting, setStarting] = useState(false);
  const returning = transactionId !== undefined;
  const title = returning ? 'نتیجه پرداخت' : 'خرید بسته';

  return (
    <AppShell pageTitle={title}>
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        <div className="mx-auto flex max-w-2xl flex-col gap-5 px-4 pb-8 pt-2 sm:px-6">
          <header className="space-y-2">
            <SectionBackLink href={workspaceRoutes.workspaceSettings}>تنظیمات فضای کاری</SectionBackLink>
            <h1 className="text-heading font-bold text-fg-primary">{title}</h1>
          </header>
          {!live ? (
            <p className={panel}>خرید بسته در محیط نمایشی در دسترس نیست.</p>
          ) : returning ? (
            returnedWorkspace && uuid.test(transactionId) ? (
              <PaymentResult
                key={`${returnedWorkspace.id}:${transactionId}`}
                workspaceId={returnedWorkspace.id}
                workspaceName={returnedWorkspace.name}
                transactionId={transactionId}
              />
            ) : (
              <p role="alert" className={panel}>
                این پرداخت برای حساب شما در دسترس نیست.
              </p>
            )
          ) : selected ? (
            <>
              <Select
                label="فضای کاری"
                hideLabel={false}
                value={selected.id}
                options={owned.map((workspace) => ({ value: workspace.id, label: workspace.name }))}
                onValueChange={setSelectedId}
                disabled={starting}
              />
              <PurchaseOffer
                key={`${selected.id}:${initialSeats}:${initialCycle}`}
                workspaceId={selected.id}
                initialSeats={initialSeats}
                initialCycle={initialCycle}
                onStarting={setStarting}
              />
            </>
          ) : (
            <p className={panel}>فقط مالک فضای کاری می‌تواند بسته بخرد.</p>
          )}
        </div>
      </div>
    </AppShell>
  );
}

function PurchaseOffer({
  workspaceId,
  initialSeats,
  initialCycle,
  onStarting,
}: {
  readonly workspaceId: string;
  readonly initialSeats: TeamPackageSeats;
  readonly initialCycle: TeamPackageCycle;
  readonly onStarting: (starting: boolean) => void;
}) {
  const [catalog, setCatalog] = useState<TeamPackageOffersView>();
  const [seats, setSeats] = useState(initialSeats);
  const [cycle, setCycle] = useState(initialCycle);
  const offer = catalog?.offers.find((item) => item.seats === seats && item.cycle === cycle);
  const latestTerm = catalog?.terms.at(-1);
  const [loadError, setLoadError] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [loading, setLoading] = useState(false);
  const [reload, setReload] = useState(0);
  const attempt = useRef<string | null>(null);
  const inFlight = useRef(false);
  const path = `${workspacePath(workspaceId)}/billing`;

  useEffect(() => {
    const controller = new AbortController();
    void http.get<TeamPackageOffersView>(`${path}/offers`, { signal: controller.signal }).then(
      (value) => {
        if (!controller.signal.aborted) setCatalog(value);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(
          isProblem(error, 'CONFLICT')
            ? 'این فضای کاری از قبل بستهٔ پولی دارد.'
            : 'در حال حاضر نتوانستیم بستهٔ قابل خرید را دریافت کنیم.',
        );
      },
    );
    return () => controller.abort();
  }, [path, reload]);

  function reloadOffer() {
    setCatalog(undefined);
    setLoadError('');
    setCheckoutError('');
    setReload((count) => count + 1);
  }

  function changeSelection(selection: { seats?: TeamPackageSeats; cycle?: TeamPackageCycle }) {
    if (selection.seats !== undefined) setSeats(selection.seats);
    if (selection.cycle !== undefined) setCycle(selection.cycle);
    attempt.current = null;
    setCheckoutError('');
  }

  async function checkout() {
    if (!offer || inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    onStarting(true);
    setCheckoutError('');
    try {
      attempt.current ??= newIdempotencyKey();
      const quote: CreatePaymentBody = {
        planId: offer.planId,
        seats: offer.seats,
        cycle: offer.cycle,
        expectedAmount: offer.amount,
        expectedSandbox: offer.sandbox,
      };
      const payment = await http.post<PaymentCheckoutView>(`${path}/payments`, quote, {
        idempotencyKey: attempt.current,
      });
      const url = new URL(payment.paymentUrl);
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid gateway URL');
      window.location.assign(url.href);
    } catch (error) {
      if (isProblem(error, 'CONFLICT')) {
        attempt.current = null;
        reloadOffer();
        setCheckoutError('اطلاعات بسته تغییر کرده است. مبلغ و نوع پرداخت را دوباره بررسی کنید.');
      } else {
        setCheckoutError(
          isProblem(error, 'IDEMPOTENCY_IN_PROGRESS')
            ? 'درخواست در حال بررسی است. کمی بعد دوباره تلاش کنید.'
            : 'اتصال به درگاه انجام نشد. دوباره تلاش کنید.',
        );
      }
      inFlight.current = false;
      setLoading(false);
      onStarting(false);
    }
  }

  return (
    <section aria-label="بستهٔ قابل خرید" className={panel}>
      {checkoutError && (
        <p role="alert" className="text-body-sm text-status-blocked">
          {checkoutError}
        </p>
      )}
      {loadError ? (
        <>
          <p role="alert" className="text-body-sm text-fg-secondary">
            {loadError}
          </p>
          <Button size="lg" variant="secondary" onClick={reloadOffer}>
            بررسی دوباره
          </Button>
        </>
      ) : offer ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="ظرفیت بسته"
              hideLabel={false}
              value={String(seats)}
              options={TEAM_PACKAGE_SEATS.map((value) => ({ value: String(value), label: seatLabel(value) }))}
              onValueChange={(value) =>
                changeSelection({ seats: TEAM_PACKAGE_SEATS.find((seat) => String(seat) === value) })
              }
              disabled={loading}
            />
            <Select
              label="دورهٔ خرید"
              hideLabel={false}
              value={cycle}
              options={TEAM_PACKAGE_CYCLES.map((value) => ({ value, label: cycleLabel[value] }))}
              onValueChange={(value) => changeSelection({ cycle: value })}
              disabled={loading}
            />
          </div>
          <dl aria-live="polite" className="divide-y divide-secondary border-t border-secondary text-body-sm">
            <div className="flex flex-wrap justify-between gap-2 py-3">
              <dt className="text-fg-secondary">فضای ذخیره‌سازی بستهٔ {offer.name}</dt>
              <dd className="font-semibold text-fg-primary">
                {amountFormat.format(offer.storageGiB)} گیگابایت
              </dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 pt-3">
              <dt className="text-fg-secondary">مبلغ پرداخت</dt>
              <dd className="text-end numeric">
                <strong className="block text-title-sm text-fg-primary">
                  {amountText(offer.amount / 10, 'IRT')}
                </strong>
                <span className="text-fg-secondary">{amountText(offer.amount, offer.currency)}</span>
              </dd>
            </div>
          </dl>
          {latestTerm && !offer.sandbox && (
            <p className="text-body-sm text-fg-secondary">
              بستهٔ تازه پس از پایان دوره‌های خریداری‌شده در{' '}
              {periodDate.format(new Date(latestTerm.periodEnd))} شروع می‌شود.
            </p>
          )}
          {offer.sandbox && (
            <p className="bg-subtle rounded-lg border border-secondary p-3 text-body-sm text-fg-secondary">
              پرداخت آزمایشی است. مبلغی از حساب کسر نمی‌شود و بستهٔ فضای کاری تغییر نمی‌کند.
            </p>
          )}
          <Button size="lg" className="w-full sm:w-auto" loading={loading} onClick={() => void checkout()}>
            {offer.sandbox ? 'رفتن به درگاه آزمایشی زیبال' : 'پرداخت در درگاه زیبال'}
          </Button>
        </>
      ) : (
        <p role="status" className="text-body-sm text-fg-secondary">
          در حال دریافت بسته و مبلغ پرداخت…
        </p>
      )}
    </section>
  );
}

function PaymentResult({
  workspaceId,
  workspaceName,
  transactionId,
}: {
  readonly workspaceId: string;
  readonly workspaceName: string;
  readonly transactionId: string;
}) {
  const [payment, setPayment] = useState<PaymentStatusView>();
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const path = `${workspacePath(workspaceId)}/billing/payments/${transactionId}`;

  useEffect(() => {
    const controller = new AbortController();
    void http.get<PaymentStatusView>(path, { signal: controller.signal }).then(
      (result) => {
        if (!controller.signal.aborted) setPayment(result);
      },
      () => {
        if (!controller.signal.aborted) setError('وضعیت پرداخت دریافت نشد. دوباره بررسی کنید.');
      },
    );
    return () => controller.abort();
  }, [path]);

  async function checkAgain() {
    setChecking(true);
    setError('');
    try {
      if (payment?.status === 'pending') await http.post(`${path}/verify`);
      setPayment(await http.get<PaymentStatusView>(path));
    } catch (error) {
      setError(
        isProblem(error, 'PAYMENT_FAILED')
          ? 'زیبال هنوز این پرداخت را تأیید نکرده است.'
          : 'بررسی پرداخت انجام نشد. دوباره تلاش کنید.',
      );
    } finally {
      setChecking(false);
    }
  }

  return (
    <section aria-label="وضعیت پرداخت" className={panel}>
      <p className="break-words text-body-sm text-fg-secondary">{workspaceName}</p>
      {payment ? (
        <div role="status" className="space-y-2">
          {payment.status === 'success' ? (
            <h2 className="text-title-sm font-bold text-status-done">
              {payment.sandbox ? 'پرداخت آزمایشی موفق بود' : 'پرداخت موفق بود'}
            </h2>
          ) : (
            <h2 className="text-title-sm font-bold text-fg-primary">
              {payment.status === 'pending' ? 'پرداخت هنوز تأیید نشده است' : 'پرداخت ناموفق بود'}
            </h2>
          )}
          <p className="text-body-sm text-fg-secondary numeric">
            {amountText(payment.amount, payment.currency)}
          </p>
          {payment.package && (
            <p className="text-body-sm text-fg-secondary">
              بستهٔ تیمی {seatLabel(payment.package.seats)} · {cycleLabel[payment.package.cycle]}
            </p>
          )}
          {payment.term ? (
            <p className="text-body-sm text-fg-secondary">
              دورهٔ اعتبار از {periodDate.format(new Date(payment.term.periodStart))} تا{' '}
              {periodDate.format(new Date(payment.term.periodEnd))}
            </p>
          ) : payment.status === 'success' ? (
            <p className="text-body-sm text-fg-secondary">
              {payment.sandbox ? 'بستهٔ فضای کاری تغییر نکرد.' : 'بستهٔ تیمی برای این فضای کاری فعال شد.'}
            </p>
          ) : null}
        </div>
      ) : (
        !error && (
          <p role="status" className="text-body-sm text-fg-secondary">
            در حال دریافت وضعیت پرداخت…
          </p>
        )
      )}
      {error && (
        <p role="alert" className="text-body-sm text-status-blocked">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {(payment?.status === 'pending' || error) && (
          <Button variant="secondary" size="lg" loading={checking} onClick={() => void checkAgain()}>
            بررسی دوباره
          </Button>
        )}
        <Link
          href={workspaceRoutes.workspaceSettings}
          className="inline-flex min-h-11 items-center text-body-sm font-semibold text-fg-brand hover:underline"
        >
          بازگشت به فضای کاری
        </Link>
      </div>
    </section>
  );
}
