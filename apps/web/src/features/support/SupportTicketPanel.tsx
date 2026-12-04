'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupportTicket, SupportTicketSummary } from '@taskin/contracts';
import { toPersianDigits } from '@taskin/jalali';
import { Button, Textarea } from '@/components/ui';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { dateTimeLabel } from '@/features/admin/lib/format';
import { newIdempotencyKey } from '@/lib/api-client';
import { problemMessage } from '@/lib/api-problem';
import { categoryLabels, SupportLabel } from './SupportLabels';
import { NewSupportTicket } from './NewSupportTicket';
import { supportApi } from './support-api';

const execute = <T,>(work: () => Promise<T>) => work();

export function SupportTicketPanel({
  staff = false,
  call = execute,
}: {
  staff?: boolean;
  call?: typeof execute;
}) {
  const [items, setItems] = useState<readonly SupportTicketSummary[]>([]);
  const [ticket, setTicket] = useState<SupportTicket>();
  const [opening, setOpening] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState('');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const fetchPage = useCallback(
    async (nextPage: number, signal?: AbortSignal) => {
      try {
        const result = await call(() => supportApi.list(staff, nextPage, signal));
        if (signal?.aborted) return;
        setItems((current) =>
          nextPage === 1
            ? result.items
            : [...current, ...result.items.filter((row) => !current.some((item) => item.id === row.id))],
        );
        setPage(nextPage);
        setHasMore(result.hasMore);
      } catch (reason) {
        if (!signal?.aborted) setError(problemMessage(reason, 'بارگذاری تیکت‌ها ممکن نشد.'));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [staff, call],
  );

  useEffect(() => {
    const life = new AbortController();
    queueMicrotask(() => {
      if (!life.signal.aborted) void fetchPage(1, life.signal);
    });
    return () => life.abort();
  }, [fetchPage]);

  function loadPage(nextPage: number) {
    setLoading(true);
    setError(undefined);
    void fetchPage(nextPage);
  }

  async function open(id: string) {
    if (opening) return;
    setOpening(id);
    setError(undefined);
    setNotice('');
    try {
      setTicket(await call(() => supportApi.get(staff, id)));
    } catch (reason) {
      setError(problemMessage(reason, 'باز کردن تیکت ممکن نشد.'));
    } finally {
      setOpening(undefined);
    }
  }

  function update(next: SupportTicket) {
    setTicket(next);
    setItems((current) => [next, ...current.filter((item) => item.id !== next.id)]);
  }

  if (ticket)
    return (
      <>
        {notice && (
          <p role="status" className="mb-3 text-body-sm text-status-done">
            {notice}
          </p>
        )}
        <TicketThread
          key={ticket.id}
          staff={staff}
          call={call}
          ticket={ticket}
          onUpdate={update}
          onBack={() => {
            setTicket(undefined);
            setNotice('');
          }}
        />
      </>
    );

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-heading font-bold text-fg-primary">{staff ? 'تیکت‌های پشتیبانی' : 'پشتیبانی'}</h1>
        {!staff && (items.length > 0 || loading || error) && (
          <Button className="min-h-11" disabled={loading} onClick={() => setCreating(true)}>
            ثبت تیکت جدید
          </Button>
        )}
      </header>
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-body-sm text-status-blocked">
          {error}
          <Button
            variant="secondary"
            className="min-h-11"
            onClick={() => loadPage(items.length > 0 ? page : 1)}
          >
            تلاش دوباره
          </Button>
        </div>
      )}
      {!error && loading && !items.length && (
        <p role="status" className="text-body-sm text-fg-secondary">
          در حال بارگذاری تیکت‌ها…
        </p>
      )}
      {!loading && !error && !items.length && (
        <div className="rounded-xl border border-secondary bg-surface p-6 text-center">
          <h2 className="mb-3 font-semibold text-fg-primary">هنوز تیکتی ثبت نشده است.</h2>
          {!staff && (
            <Button className="min-h-11" onClick={() => setCreating(true)}>
              ثبت تیکت جدید
            </Button>
          )}
        </div>
      )}
      {items.length > 0 && (
        <ul
          aria-label="فهرست تیکت‌ها"
          className="divide-y divide-secondary rounded-xl border border-secondary bg-surface"
        >
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="grid min-h-11 w-full min-w-0 gap-2 rounded-lg px-4 py-4 text-start hover:bg-hover sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-4"
                disabled={Boolean(opening)}
                onClick={() => void open(item.id)}
              >
                <div className="min-w-0">
                  <p className="text-caption text-fg-secondary">
                    تیکت {toPersianDigits(item.number)} · {categoryLabels[item.category]}
                  </p>
                  <p className="break-words font-semibold text-fg-primary">{item.subject}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <SupportLabel priority={item.priority} />
                  <SupportLabel status={item.status} />
                </div>
                <time dateTime={item.updatedAt} className="text-caption text-fg-secondary">
                  {dateTimeLabel(item.updatedAt)}
                </time>
              </button>
            </li>
          ))}
        </ul>
      )}
      {hasMore && (
        <Button
          variant="secondary"
          className="min-h-11 self-start"
          loading={loading}
          onClick={() => loadPage(page + 1)}
        >
          نمایش بیشتر
        </Button>
      )}
      {creating && (
        <NewSupportTicket
          onClose={() => setCreating(false)}
          onCreated={(created) => {
            setCreating(false);
            setNotice('تیکت شما ثبت شد.');
            update(created);
          }}
        />
      )}
    </div>
  );
}

function TicketThread({
  staff,
  call,
  ticket,
  onUpdate,
  onBack,
}: {
  staff: boolean;
  call: typeof execute;
  ticket: SupportTicket;
  onUpdate: (ticket: SupportTicket) => void;
  onBack: () => void;
}) {
  const [reply, setReply] = useState('');
  const [replyInvalid, setReplyInvalid] = useState(false);
  const replyInput = useRef<HTMLTextAreaElement>(null);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [closing, setClosing] = useState(false);
  const command = useRef<{ message: string; key: string } | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  async function run(work: () => Promise<SupportTicket>, after?: () => void) {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      onUpdate(await call(work));
      after?.();
    } catch (reason) {
      setError(problemMessage(reason, 'انجام این عملیات ممکن نشد.'));
    } finally {
      setPending(false);
    }
  }

  async function download() {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      const file = await call(() => supportApi.attachment(staff, ticket.id));
      const data = Uint8Array.from(atob(file.data), (char) => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([data], { type: file.mediaType }));
      const link = document.createElement('a');
      link.href = url;
      link.download = file.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) {
      setError(problemMessage(reason, 'دریافت پیوست ممکن نشد.'));
    } finally {
      setPending(false);
    }
  }

  function send() {
    const message = reply.trim();
    if (!message) {
      setReplyInvalid(true);
      replyInput.current?.focus();
      return;
    }
    if (command.current?.message !== message) command.current = { message, key: newIdempotencyKey() };
    const key = command.current.key;
    void run(
      () => supportApi.reply(staff, ticket.id, message, key),
      () => {
        setReply('');
        command.current = undefined;
      },
    );
  }

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <Button variant="secondary" className="min-h-11 self-start" onClick={onBack} disabled={pending}>
        بازگشت به تیکت‌ها
      </Button>
      <header className="rounded-xl border border-secondary bg-surface p-4">
        <p className="text-caption text-fg-secondary">
          تیکت {toPersianDigits(ticket.number)} · {categoryLabels[ticket.category]}
        </p>
        <h1 ref={heading} tabIndex={-1} className="my-2 break-words text-heading font-bold text-fg-primary">
          {ticket.subject}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <SupportLabel status={ticket.status} />
          <SupportLabel priority={ticket.priority} />
        </div>
      </header>
      <ol aria-label="رشتهٔ پاسخ‌ها" className="space-y-3">
        {ticket.messages.map((entry, index) => (
          <li key={entry.id} className="rounded-xl border border-secondary bg-surface p-4">
            <header className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-fg-primary">
                {entry.author === 'support' ? 'تیم پشتیبانی' : staff ? 'درخواست‌کننده' : 'شما'}
              </span>
              <time dateTime={entry.createdAt} className="text-caption text-fg-secondary">
                {dateTimeLabel(entry.createdAt)}
              </time>
            </header>
            <p className="whitespace-pre-wrap break-words text-body-sm text-fg-primary">{entry.message}</p>
            {index === 0 && ticket.attachment && (
              <Button
                variant="secondary"
                className="mt-3 min-h-11 max-w-full"
                onClick={() => void download()}
                disabled={pending}
              >
                <span className="truncate">{`دریافت پیوست · ${ticket.attachment.filename}`}</span>
              </Button>
            )}
          </li>
        ))}
      </ol>
      {ticket.status !== 'closed' && (
        <form
          noValidate
          className="rounded-xl border border-secondary bg-surface p-4"
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
        >
          <Textarea
            ref={replyInput}
            label="پاسخ جدید"
            required
            disabled={pending}
            error={replyInvalid ? 'متن پاسخ را وارد کنید.' : undefined}
            value={reply}
            maxLength={4000}
            rows={3}
            onChange={(event) => {
              setReply(event.target.value);
              setReplyInvalid(false);
            }}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="submit" className="min-h-11" loading={pending}>
              ارسال پاسخ
            </Button>
            {staff && ticket.status === 'open' && (
              <Button
                variant="secondary"
                className="min-h-11"
                disabled={pending}
                onClick={() => void run(() => supportApi.status(staff, ticket.id, 'reviewing'))}
              >
                شروع بررسی
              </Button>
            )}
            <Button
              variant="secondary"
              className="min-h-11"
              disabled={pending}
              onClick={() => {
                setError(undefined);
                setClosing(true);
              }}
            >
              بستن تیکت
            </Button>
          </div>
        </form>
      )}
      {error && !closing && (
        <p role="alert" className="text-body-sm text-status-blocked">
          {error}
        </p>
      )}
      {closing && (
        <ConfirmDialog
          open
          title="بستن تیکت"
          description="پس از بستن، ارسال پاسخ در این تیکت ممکن نیست."
          confirmLabel="بستن تیکت"
          busy={pending}
          error={error}
          onClose={() => {
            if (!pending) setClosing(false);
          }}
          onConfirm={() =>
            void run(
              () => supportApi.status(staff, ticket.id, 'closed'),
              () => setClosing(false),
            )
          }
        >
          <p className="break-words text-body-sm text-fg-secondary">{ticket.subject}</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
