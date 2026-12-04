'use client';

import { useState } from 'react';
import type { DeleteWorkspaceBody, OtpChallenge, Workspace } from '@taskin/contracts';
import { Button, Checkbox, Input, Modal } from '@/components/ui';
import { WarningIcon } from '@/components/icons';
import { useNow } from '@/hooks/useNow';
import { challengeTiming, otpDigits } from '@/features/auth/lib/auth-input';
import { problemMessage } from '@/lib/api-problem';
import { formatCount } from '@/lib/format';

interface DeleteWorkspaceModalProps {
  readonly workspace: Workspace;
  readonly onClose: () => void;
  readonly requestCode: () => Promise<OtpChallenge>;
  readonly onConfirm: (body: DeleteWorkspaceBody) => Promise<void>;
  readonly demo: boolean;
}

export function DeleteWorkspaceModal({
  workspace,
  onClose,
  requestCode,
  onConfirm,
  demo,
}: DeleteWorkspaceModalProps) {
  const [typed, setTyped] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [challenge, setChallenge] = useState<(ReturnType<typeof challengeTiming> & { id: string }) | null>(
    null,
  );
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<'send' | 'delete' | null>(null);
  const now = useNow(1000)?.getTime() ?? 0;
  const remaining = challenge ? Math.max(0, Math.ceil((challenge.resendAt - now) / 1000)) : 0;
  const expired = challenge !== null && now >= challenge.expiresAt;
  const matches = typed.trim() === workspace.name;
  const ready =
    matches && acknowledged && challenge !== null && !expired && code.length === challenge.codeLength;

  async function send() {
    if (busy || remaining > 0) return;
    setBusy('send');
    setError(undefined);
    try {
      const next = await requestCode();
      setChallenge({ id: next.challengeId, ...challengeTiming(next, Date.now()) });
      setCode('');
    } catch (failure) {
      setError(problemMessage(failure, 'ارسال کد ممکن نشد. دوباره تلاش کنید.'));
    } finally {
      setBusy(null);
    }
  }

  async function confirm() {
    if (busy || !ready || !challenge) return;
    if (demo && code !== '123456') {
      setError('کد واردشده درست نیست.');
      return;
    }
    setBusy('delete');
    setError(undefined);
    try {
      await onConfirm({ confirmName: workspace.name, challengeId: challenge.id, code });
    } catch (failure) {
      setError(problemMessage(failure, 'حذف فضای کاری ممکن نشد. دوباره تلاش کنید.'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      size="sm"
      dismissOnOverlayClick={false}
      title="حذف دائمی فضای کاری"
      description={`«${workspace.name}» برای همه اعضا از دسترس خارج می‌شود. این کار بازگشت‌پذیر نیست.`}
      icon={<WarningIcon size={20} />}
      footer={
        <>
          <Button variant="secondary" className="min-h-11" onClick={onClose} disabled={busy !== null}>
            انصراف
          </Button>
          <Button
            variant="destructive"
            className="min-h-11"
            disabled={!ready || busy === 'send'}
            loading={busy === 'delete'}
            onClick={() => void confirm()}
          >
            حذف دائمی
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Input
          label="نام فضای کاری برای تأیید"
          value={typed}
          className="min-h-11"
          onChange={(event) => setTyped(event.target.value)}
          autoComplete="off"
          maxLength={40}
          spellCheck={false}
          error={typed && !matches ? 'نام واردشده با نام فضای کاری یکسان نیست.' : undefined}
          data-autofocus
        />
        <Checkbox
          checked={acknowledged}
          touchTarget
          onCheckedChange={setAcknowledged}
          label="می‌دانم همه اعضا دسترسی به داده‌های این فضا را از دست می‌دهند."
        />
        <section className="flex flex-col gap-3 border-t border-secondary pt-4" aria-label="تأیید با پیامک">
          <p aria-live="polite" className="text-body-sm text-fg-secondary">
            {challenge
              ? demo
                ? 'کد نمایشی ۱۲۳۴۵۶ است.'
                : 'کد به شمارهٔ ثبت‌شدهٔ مالک پیامک شد.'
              : 'کد تأیید به شمارهٔ ثبت‌شدهٔ مالک پیامک می‌شود.'}
          </p>
          {challenge && (
            <Input
              label="کد یک‌بارمصرف"
              value={code}
              className="min-h-11 text-left"
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              onChange={(event) => {
                setError(undefined);
                setCode(otpDigits(event.target.value, challenge.codeLength));
              }}
              error={error ?? (expired ? 'اعتبار کد تمام شده است. کد تازه بگیرید.' : undefined)}
            />
          )}
          {!challenge && error && (
            <p role="alert" className="text-caption text-status-blocked">
              {error}
            </p>
          )}
          <Button
            variant="secondary"
            className="min-h-11 self-start"
            onClick={() => void send()}
            loading={busy === 'send'}
            disabled={remaining > 0 || busy === 'delete'}
          >
            {challenge
              ? remaining > 0
                ? `ارسال مجدد تا ${formatCount(remaining)} ثانیه`
                : 'ارسال مجدد کد'
              : 'ارسال کد'}
          </Button>
        </section>
      </div>
    </Modal>
  );
}
