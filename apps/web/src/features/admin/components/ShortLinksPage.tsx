'use client';

import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  normalizeShortLinkUrl,
  SHORT_LINK_CODE_PATTERN,
  SHORT_LINK_URL_LIMIT,
  type ShortLinkView,
} from '@taskin/contracts';
import { toPersianDigits } from '@taskin/jalali';
import { Badge, Button, Input, Select, Textarea } from '@/components/ui';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { DataTable, TableFrame } from '@/components/shared/DataTable';
import { FormError } from '@/components/shared/FormError';
import { LinkIcon } from '@/components/icons';
import { isProblem } from '@/lib/api-client';
import { problemMessage } from '@/lib/api-problem';
import { shortLinksApi, type ShortLinkStatusFilter } from '../api/short-links-api';
import { dateTimeLabel } from '../lib/format';
import { useAdmin, useAdminMe } from '../hooks/AdminSession';
import { useAdminLoad } from '../hooks/use-admin-load';
import { EmptyState, Loaded, PageHeader, Panel, TD, TH } from './AdminUi';

const statuses = [
  { value: '', label: 'همه وضعیت‌ها' },
  { value: 'active', label: 'فعال' },
  { value: 'inactive', label: 'غیرفعال' },
] as const;

const blankForm = { targetUrl: '', code: '', title: '', description: '' };

function Url({ children }: { readonly children: string }) {
  return (
    <bdi
      dir="ltr"
      title={children}
      className="block max-w-[28ch] truncate text-left text-body-sm sm:max-w-[34ch]"
    >
      {children}
    </bdi>
  );
}

function LinkTitle({ item }: { readonly item: ShortLinkView }) {
  return (
    <div className="min-w-0">
      <p className="break-words font-semibold text-fg-primary">
        {item.title || <bdi dir="ltr">{item.code}</bdi>}
      </p>
      {item.description && (
        <p className="mt-1 line-clamp-2 break-words text-caption text-fg-secondary" title={item.description}>
          {item.description}
        </p>
      )}
    </div>
  );
}

function LinkStatus({ item }: { readonly item: ShortLinkView }) {
  return (
    <Badge tone={item.isActive ? 'success' : 'neutral'} dot>
      {item.isActive ? 'فعال' : 'غیرفعال'}
    </Badge>
  );
}

function LinkDate({ item }: { readonly item: ShortLinkView }) {
  return (
    <time dateTime={item.createdAt} className="whitespace-nowrap">
      {dateTimeLabel(item.createdAt)}
    </time>
  );
}

export function ShortLinksPage() {
  const { role } = useAdminMe();
  return (
    <>
      <PageHeader
        title="کوتاه‌کننده لینک"
        description="لینک‌های کمپین و محتوا را کوتاه کنید و تعداد کلیک‌ها را ببینید."
      />
      {role === 'SUPER_ADMIN' || role === 'ADMIN' ? (
        <ShortLinksManager />
      ) : (
        <EmptyState
          title="دسترسی به کوتاه‌کننده لینک محدود است."
          hint="برای دسترسی با مدیر پلتفرم تماس بگیرید."
        />
      )}
    </>
  );
}

function ShortLinksManager() {
  const { call } = useAdmin();
  const statusId = useId();
  const destinationInput = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState(blankForm);
  const [editing, setEditing] = useState<ShortLinkView | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ targetUrl?: string; code?: string }>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ShortLinkView | null>(null);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<ShortLinkStatusFilter>('');
  const [page, setPage] = useState(1);
  const load = useAdminLoad(JSON.stringify([q, status, page]), () => shortLinksApi.list({ q, status, page }));
  const busy = pending !== null;

  function resetForm() {
    setEditing(null);
    setForm(blankForm);
    setFieldErrors({});
    setSaveError(null);
  }

  function edit(item: ShortLinkView) {
    setEditing(item);
    setForm({
      targetUrl: item.targetUrl,
      code: item.code,
      title: item.title ?? '',
      description: item.description ?? '',
    });
    setFieldErrors({});
    setSaveError(null);
    destinationInput.current?.focus();
  }

  function refresh(announcement: string) {
    setMessage(announcement);
    setCopied(null);
    load.reload();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const targetUrl = normalizeShortLinkUrl(form.targetUrl);
    const code = form.code.trim();
    const codeError =
      !editing && code && !SHORT_LINK_CODE_PATTERN.test(code)
        ? '۳ تا ۳۲ نویسه، با حرف کوچک انگلیسی یا عدد شروع شود و فقط از حروف کوچک، اعداد و خط تیره استفاده کند.'
        : undefined;
    setFieldErrors({
      targetUrl: targetUrl ? undefined : 'آدرس معتبر با https:// یا http:// وارد کنید.',
      code: codeError,
    });
    setSaveError(null);
    if (!targetUrl || codeError) return;

    setPending('save');
    setMessage('');
    const body = {
      targetUrl,
      title: form.title.trim() || null,
      description: form.description.trim() || null,
    };
    try {
      if (editing) {
        await call(() => shortLinksApi.update(editing.id, body));
      } else {
        await call(() => shortLinksApi.create({ ...body, ...(code ? { code } : {}) }));
        setPage(1);
        setQ('');
        setSearch('');
        setStatus('');
      }
      refresh(editing ? 'تغییرات لینک ذخیره شد.' : 'لینک کوتاه ساخته شد.');
      resetForm();
    } catch (error) {
      if (code && !editing && isProblem(error, 'CONFLICT'))
        setFieldErrors({ code: 'این شناسه از قبل استفاده شده است.' });
      else setSaveError(problemMessage(error, 'ذخیره لینک ممکن نشد.'));
    } finally {
      setPending(null);
    }
  }

  async function toggle(item: ShortLinkView) {
    if (busy) return;
    setPending(item.id);
    setListError(null);
    setMessage('');
    try {
      await call(() => shortLinksApi.update(item.id, { isActive: !item.isActive }));
      if (status && load.data?.items.length === 1 && page > 1) setPage(page - 1);
      refresh(item.isActive ? 'لینک غیرفعال شد.' : 'لینک فعال شد.');
    } catch (error) {
      setListError(problemMessage(error, 'تغییر وضعیت لینک ممکن نشد.'));
    } finally {
      setPending(null);
    }
  }

  async function remove() {
    if (!deleting || busy) return;
    setPending(deleting.id);
    setDeleteError(null);
    setMessage('');
    try {
      await call(() => shortLinksApi.delete(deleting.id));
      if (editing?.id === deleting.id) resetForm();
      if (load.data?.items.length === 1 && page > 1) setPage(page - 1);
      setDeleting(null);
      refresh('لینک کوتاه حذف شد.');
    } catch (error) {
      setDeleteError(problemMessage(error, 'حذف لینک ممکن نشد.'));
    } finally {
      setPending(null);
    }
  }

  async function copy(item: ShortLinkView) {
    setListError(null);
    setMessage('');
    try {
      await navigator.clipboard.writeText(new URL(`/s/${item.code}`, window.location.origin).href);
      setCopied(item.id);
      setMessage('لینک کوتاه کپی شد.');
    } catch {
      setListError('کپی خودکار ممکن نشد. نشانی کوتاه را دستی کپی کنید.');
    }
  }

  function actions(item: ShortLinkView) {
    return (
      <div className="flex flex-wrap gap-1">
        <Button size="sm" className="min-h-11" variant="ghost" disabled={busy} onClick={() => edit(item)}>
          ویرایش
        </Button>
        <Button
          size="sm"
          className="min-h-11"
          variant="ghost"
          disabled={busy}
          loading={pending === item.id && !deleting}
          onClick={() => void toggle(item)}
        >
          {item.isActive ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
        </Button>
        <Button
          size="sm"
          className="min-h-11"
          variant="ghost"
          disabled={busy}
          onClick={() => {
            setDeleteError(null);
            setDeleting(item);
          }}
        >
          حذف
        </Button>
      </div>
    );
  }

  function shortUrl(item: ShortLinkView) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-x-2">
        <a
          href={`/s/${item.code}`}
          target="_blank"
          rel="noreferrer"
          className="max-w-full break-all text-body-sm text-fg-brand underline underline-offset-2"
        >
          <bdi dir="ltr">/s/{item.code}</bdi>
        </a>
        <Button
          size="sm"
          className="min-h-11"
          variant="ghost"
          aria-label="کپی لینک کوتاه"
          onClick={() => void copy(item)}
        >
          {copied === item.id ? 'کپی شد' : 'کپی'}
        </Button>
      </div>
    );
  }

  const cells: { label: string; content: (item: ShortLinkView) => ReactNode }[] = [
    { label: 'عنوان', content: (item) => <LinkTitle item={item} /> },
    { label: 'لینک کوتاه', content: shortUrl },
    { label: 'مقصد', content: (item) => <Url>{item.targetUrl}</Url> },
    {
      label: 'کلیک‌ها',
      content: (item) => <span className="tabular-nums">{toPersianDigits(item.clicks)}</span>,
    },
    { label: 'وضعیت', content: (item) => <LinkStatus item={item} /> },
    { label: 'تاریخ ساخت', content: (item) => <LinkDate item={item} /> },
    { label: 'عملیات', content: actions },
  ];

  return (
    <>
      <Panel title={editing ? 'ویرایش لینک کوتاه' : 'ساخت لینک کوتاه'} id="short-link-form">
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => void save(event)} noValidate>
          <Input
            ref={destinationInput}
            type="url"
            required
            label="آدرس مقصد"
            dir="ltr"
            className="min-h-11 text-left"
            containerClassName="sm:col-span-2"
            placeholder="https://example.com/campaign"
            maxLength={SHORT_LINK_URL_LIMIT}
            disabled={busy}
            value={form.targetUrl}
            error={fieldErrors.targetUrl}
            onChange={(event) => setForm({ ...form, targetUrl: event.target.value })}
          />
          <Input
            label="شناسه کوتاه"
            dir="ltr"
            className="min-h-11 text-left"
            maxLength={32}
            disabled={busy || Boolean(editing)}
            value={form.code}
            error={fieldErrors.code}
            hint={
              editing
                ? 'شناسه لینک پس از ساخت ثابت می‌ماند.'
                : 'اختیاری. اگر خالی بماند، خودکار ساخته می‌شود.'
            }
            onChange={(event) => setForm({ ...form, code: event.target.value })}
          />
          <Input
            label="عنوان (اختیاری)"
            className="min-h-11"
            maxLength={160}
            disabled={busy}
            value={form.title}
            onChange={(event) => setForm({ ...form, title: event.target.value })}
          />
          <Textarea
            label="توضیح (اختیاری)"
            containerClassName="sm:col-span-2"
            rows={2}
            maxLength={500}
            disabled={busy}
            value={form.description}
            onChange={(event) => setForm({ ...form, description: event.target.value })}
          />
          <FormError message={saveError} className="sm:col-span-2" />
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button
              className="min-h-11 w-full sm:w-auto"
              type="submit"
              disabled={busy}
              loading={pending === 'save'}
              iconStart={<LinkIcon size={16} />}
            >
              {editing ? 'ذخیره تغییرات' : 'ساخت لینک'}
            </Button>
            {editing && (
              <Button
                className="min-h-11 w-full sm:w-auto"
                variant="secondary"
                disabled={busy}
                onClick={resetForm}
              >
                انصراف
              </Button>
            )}
          </div>
        </form>
      </Panel>
      <p id={statusId} role="status" className={message ? 'mb-4 text-body-sm text-status-done' : 'sr-only'}>
        {message}
      </p>
      <Panel title="لینک‌های کوتاه">
        <form
          className="mb-4 grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto]"
          onSubmit={(event) => {
            event.preventDefault();
            setQ(search.trim());
            setPage(1);
          }}
        >
          <Input
            label="جست‌وجو"
            placeholder="عنوان، شناسه یا مقصد"
            maxLength={160}
            className="min-h-11"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Select
            options={statuses}
            value={status}
            onValueChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            label="وضعیت"
            hideLabel={false}
            className="[&_button]:min-h-11"
          />
          <Button className="min-h-11" type="submit" variant="secondary">
            جست‌وجو
          </Button>
        </form>
        <FormError message={listError} className="mb-3" />
        <div aria-busy={load.loading} aria-describedby={statusId}>
          <Loaded load={load}>
            {({ items, hasMore }) => (
              <>
                {items.length === 0 ? (
                  <EmptyState
                    title={
                      q || status ? 'لینکی با این فیلترها پیدا نشد.' : 'هنوز لینک کوتاهی ساخته نشده است.'
                    }
                    action={
                      q || status ? (
                        <Button
                          variant="secondary"
                          className="min-h-11"
                          onClick={() => {
                            setSearch('');
                            setQ('');
                            setStatus('');
                            setPage(1);
                          }}
                        >
                          پاک‌کردن فیلترها
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          className="min-h-11"
                          onClick={() => destinationInput.current?.focus()}
                        >
                          ساخت اولین لینک
                        </Button>
                      )
                    }
                  />
                ) : (
                  <>
                    <div className="hidden xl:block">
                      <TableFrame label="جدول لینک‌های کوتاه">
                        <DataTable>
                          <thead>
                            <tr>
                              {cells.map(({ label }) => (
                                <th key={label} scope="col" className={TH}>
                                  {label}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {items.map((item) => (
                              <tr key={item.id}>
                                {cells.map(({ label, content }) => (
                                  <td key={label} className={TD}>
                                    {content(item)}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </DataTable>
                      </TableFrame>
                    </div>
                    <ul className="divide-y divide-secondary border-y border-secondary xl:hidden">
                      {items.map((item) => (
                        <li key={item.id} className="grid gap-3 py-4">
                          <div className="flex items-start justify-between gap-3">
                            <LinkTitle item={item} />
                            <LinkStatus item={item} />
                          </div>
                          <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-caption text-fg-secondary">
                            <dt>لینک کوتاه</dt>
                            <dd>{shortUrl(item)}</dd>
                            <dt>مقصد</dt>
                            <dd>
                              <Url>{item.targetUrl}</Url>
                            </dd>
                            <dt>کلیک‌ها</dt>
                            <dd className="tabular-nums">{toPersianDigits(item.clicks)}</dd>
                            <dt>تاریخ ساخت</dt>
                            <dd>
                              <LinkDate item={item} />
                            </dd>
                          </dl>
                          {actions(item)}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {(hasMore || page > 1) && (
                  <nav aria-label="صفحه‌بندی لینک‌ها" className="mt-4 flex flex-wrap items-center gap-2">
                    <Button
                      className="min-h-11"
                      variant="secondary"
                      size="sm"
                      disabled={page === 1 || load.loading}
                      onClick={() => setPage(page - 1)}
                    >
                      قبلی
                    </Button>
                    <span className="px-2 text-caption text-fg-secondary">صفحه {toPersianDigits(page)}</span>
                    <Button
                      className="min-h-11"
                      variant="secondary"
                      size="sm"
                      disabled={!hasMore || load.loading || page === 10000}
                      onClick={() => setPage(page + 1)}
                    >
                      بعدی
                    </Button>
                  </nav>
                )}
              </>
            )}
          </Loaded>
        </div>
      </Panel>
      {deleting && (
        <ConfirmDialog
          open
          role="alertdialog"
          dismissOnOverlayClick={false}
          title={`حذف «${deleting.title || deleting.code}»`}
          description="پس از حذف، این نشانی کوتاه دیگر به مقصد هدایت نمی‌شود."
          confirmLabel="حذف لینک"
          busyLabel="در حال حذف"
          busy={pending === deleting.id}
          error={deleteError}
          onClose={() => {
            if (!busy) setDeleting(null);
          }}
          onConfirm={() => void remove()}
        >
          <bdi dir="ltr" className="break-all text-body-sm text-fg-secondary">
            /s/{deleting.code}
          </bdi>
        </ConfirmDialog>
      )}
    </>
  );
}
