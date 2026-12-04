'use client';

import { useCallback } from 'react';

import type { CreateInvitationsResult, Department, Invitation } from '@taskin/contracts';
import type { InvitationDraft } from '@/store/workspace-reducer';
import { ROLES } from '@/data/reference';
import { formatCount } from '@/lib/format';
import { CHANNEL_LABELS, formatRecipient } from '@taskin/text';
import { Badge, Button, Input, Modal, Select, Textarea } from '@/components/ui';
import { CheckIcon, SendIcon, UserAddIcon } from '@/components/icons';
import { PendingInvitationRow } from '@/features/workspace/components/directory/PendingInvitationRow';
import { useInvitationForm } from '@/features/workspace/hooks/useInvitationForm';

export interface InviteMemberModalProps {
  readonly open: boolean;
  readonly invitations: readonly Invitation[];
  readonly departments: readonly Department[];
  readonly onClose: () => void;
  readonly onSubmit: (draft: InvitationDraft, commandId: string) => Promise<CreateInvitationsResult | void>;
  readonly onRevoke?: (invitationId: string) => void;
  readonly onRetrySms?: (invitationId: string, commandId: string) => Promise<void>;
}
const INVITABLE_ROLES = ROLES.filter((role) => !role.locked);

/**
 * Invites colleagues by email or Iranian mobile number, with a role and department. Each entry
 * is classified as it is committed: emails are invited by email; mobile numbers (written as
 * `09…`, `+98…` or `0098…`, in Persian or Latin digits) are normalised and invited by SMS.
 * A typo, an existing member or a pending invite is flagged on the entry itself instead of
 * failing the whole batch.
 */
export function InviteMemberModal({
  open,
  invitations,
  departments,
  onClose,
  onSubmit,
  onRevoke,
  onRetrySms,
}: InviteMemberModalProps) {
  const {
    sent,
    fields,
    errors,
    change,
    role,
    setRole,
    department,
    setDepartment,
    message,
    setMessage,
    nameRef,
    addressRef,
    id,
    submit,
    submitting,
    submitError,
  } = useInvitationForm({ open, invitations, departments, onSubmit });
  const focusSent = useCallback((heading: HTMLHeadingElement | null) => heading?.focus(), []);

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      size="md"
      title="دعوت همکار"
      description="برای هم‌تیمی‌هایتان دعوت‌نامه بفرستید تا به فضای کاری بپیوندند."
      className="max-sm:max-h-[90dvh] max-sm:[&>div]:px-4 [&>footer]:shrink-0 max-sm:[&>footer]:px-4 [&>header]:shrink-0 max-sm:[&>header]:px-4"
      icon={<UserAddIcon size={20} />}
      footer={
        sent ? (
          <Button className="min-h-11" onClick={onClose}>
            بستن پنجره
          </Button>
        ) : (
          <>
            <Button variant="secondary" className="min-h-11" onClick={onClose} disabled={submitting}>
              انصراف
            </Button>
            <Button
              className="min-h-11"
              type="submit"
              form={id}
              loading={submitting}
              iconStart={<SendIcon size={18} />}
            >
              ارسال دعوت‌نامه
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-4">
        {sent ? (
          <section
            aria-labelledby={`${id}-sent`}
            className="flex items-start gap-3 rounded-xl border border-secondary bg-sunken p-4"
          >
            <CheckIcon size={22} className="shrink-0 text-status-done" aria-hidden="true" />
            <div className="min-w-0">
              <h3 id={`${id}-sent`} tabIndex={-1} ref={focusSent} className="font-semibold text-fg-primary">
                دعوت‌نامه ثبت شد
              </h3>
              <p role="status" className="break-words text-body-sm text-fg-secondary">
                {sent.name} · {CHANNEL_LABELS[sent.channel]} · <bdi dir="ltr">{formatRecipient(sent)}</bdi>
              </p>
            </div>
          </section>
        ) : (
          <form
            id={id}
            className="flex flex-col gap-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                ref={nameRef}
                label="نام و نام خانوادگی"
                placeholder="مثلاً سارا محمدی"
                value={fields.name}
                onChange={(event) => change('name', event.target.value)}
                maxLength={120}
                required
                disabled={submitting}
                {...(errors.name ? { error: errors.name } : {})}
                className="min-h-11"
                data-autofocus
              />
              <Input
                ref={addressRef}
                label="ایمیل یا شماره موبایل"
                placeholder="name@company.com یا ۰۹۱۲…"
                value={fields.address}
                onChange={(event) => change('address', event.target.value)}
                maxLength={254}
                dir="ltr"
                autoCapitalize="off"
                autoComplete="off"
                spellCheck={false}
                required
                disabled={submitting}
                {...(errors.address ? { error: errors.address } : {})}
                className="min-h-11 text-left"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="نقش"
                hideLabel={false}
                className="min-h-11"
                value={role}
                onValueChange={setRole}
                disabled={submitting}
                options={INVITABLE_ROLES.map((entry) => ({
                  value: entry.id,
                  label: entry.name,
                  description: entry.description,
                }))}
              />
              <Select
                label="دپارتمان"
                hideLabel={false}
                className="min-h-11"
                value={department}
                onValueChange={setDepartment}
                disabled={submitting}
                options={[
                  { value: '', label: 'بدون دپارتمان' },
                  ...departments.map((entry) => ({ value: entry.id, label: entry.name })),
                ]}
              />
            </div>

            <Textarea
              label="پیام شخصی (اختیاری)"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="چند خط خوش‌آمدگویی که همراه دعوت‌نامه ارسال می‌شود…"
              maxLength={280}
              disabled={submitting}
              className="min-h-20"
            />

            {submitError && (
              <p role="alert" className="text-caption text-status-blocked">
                {submitError}
              </p>
            )}
          </form>
        )}
        {invitations.length > 0 && (
          <section
            aria-labelledby={`${id}-pending`}
            className="flex flex-col gap-2 border-t border-secondary pt-4"
          >
            <div className="flex items-center gap-2">
              <h3 id={`${id}-pending`} className="text-body-sm font-semibold text-fg-primary">
                دعوت‌های در انتظار
              </h3>
              <Badge tone="neutral" size="sm" numeric>
                {formatCount(invitations.length)}
              </Badge>
            </div>
            <ul className="flex flex-col gap-1.5 max-sm:[&_button]:min-h-11 max-sm:[&_button]:min-w-11">
              {invitations.map((invitation) => (
                <PendingInvitationRow
                  key={invitation.id}
                  invitation={invitation}
                  departments={departments}
                  {...(onRetrySms ? { onRetrySms } : {})}
                  {...(onRevoke ? { onRevoke } : {})}
                />
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  );
}
