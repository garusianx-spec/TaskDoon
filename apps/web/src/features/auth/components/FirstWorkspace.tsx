'use client';

import { useState, type FormEvent } from 'react';
import type { MeUser } from '@taskin/contracts';
import { problemMessage } from '@/lib/api-problem';
import type { LiveStore } from '@/store/live/live-store';
import { Button } from '@/components/ui';
import { AuthInput as Input } from '@/features/auth/components/AuthFields';
import { BriefcaseIcon, LogoutIcon } from '@/components/icons';
import { AuthCard } from '@/features/auth/components/AuthCard';

/**
 * A new account belongs to no workspace yet: create one (and become its owner), or wait for an
 * invitation.
 */
export function FirstWorkspace({ store, user }: { readonly store: LiveStore; readonly user: MeUser | null }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('نام فضای کاری را بنویسید.');
      return;
    }
    setBusy(true);
    setError(null);
    store
      .createFirstWorkspace(name.trim())
      .catch((failure: unknown) => setError(problemMessage(failure)))
      .finally(() => setBusy(false));
  };

  return (
    <AuthCard
      labelledBy="first-workspace-title"
      title={user ? `${user.fullName}، خوش آمدید` : 'خوش آمدید'}
      description="هنوز عضو هیچ فضای کاری نیستید. فضای کاری تیم خود را بسازید، یا منتظر دعوت همکاران بمانید."
    >
      <form aria-busy={busy} className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        <fieldset disabled={busy} className="auth-fields">
          <p className="auth-inline-note">
            با ساخت این فضا، مالک آن می‌شوید و می‌توانید اعضا و دسترسی‌ها را مدیریت کنید. اگر دعوت‌نامه دارید،
            همان پیوند دعوت را باز کنید؛ نیازی به ساخت فضای تازه نیست.
          </p>
          <Input
            label="نام فضای کاری"
            name="workspace"
            maxLength={40}
            value={name}
            onChange={(event) => setName(event.target.value)}
            iconStart={<BriefcaseIcon size={18} />}
          />
          {error && (
            <p role="alert" className="text-caption text-status-blocked">
              {error}
            </p>
          )}
          <Button type="submit" fullWidth size="lg" loading={busy}>
            ساخت فضای کاری
          </Button>
          <Button
            variant="ghost"
            type="button"
            iconStart={<LogoutIcon size={18} />}
            onClick={() => void store.signOut()}
          >
            خروج از حساب
          </Button>
          <Button
            variant="link"
            type="button"
            onClick={() => {
              setBusy(true);
              void store
                .signedIn()
                .catch((failure: unknown) => setError(problemMessage(failure)))
                .finally(() => setBusy(false));
            }}
          >
            بررسی دوبارهٔ عضویت در تیم
          </Button>
        </fieldset>
      </form>
    </AuthCard>
  );
}
