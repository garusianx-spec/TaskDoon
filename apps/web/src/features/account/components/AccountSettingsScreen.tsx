'use client';

import { AppShell } from '@/components/layout/AppShell';
import { NavigationList, NavigationRow, SectionBackLink } from '@/components/layout/NavigationList';
import { ThemePicker } from '@/components/layout/ThemePicker';
import { ProfileAvatar } from '@/features/account/components/ProfileAvatar';
import { ProfilePhotoControl } from '@/features/account/components/ProfilePhotoControl';
import { ClockIcon, LogoutIcon, MonitorIcon, ShieldIcon, UserIcon } from '@/components/icons';
import { useOverlays } from '@/components/overlays/context';
import { useWorkspace } from '@/store/WorkspaceProvider';
import { roleLabel } from '@/data/reference';
import { workspaceRoutes } from '@/lib/workspace-navigation';

export function AccountSettingsScreen() {
  const { currentUser, state } = useWorkspace();
  const { open } = useOverlays();
  return (
    <AppShell>
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        <div className="mx-auto flex max-w-2xl flex-col gap-5 px-4 pb-6 pt-2 sm:px-6">
          <header className="flex flex-col gap-2">
            <SectionBackLink href={workspaceRoutes.more}>بیشتر</SectionBackLink>
            <h1 className="text-heading font-bold text-fg-primary">حساب من</h1>
          </header>
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-secondary bg-surface p-4">
            <ProfileAvatar
              avatarUrl={currentUser.avatarUrl ?? null}
              name={currentUser.fullName}
              initials={currentUser.initials}
              tone={currentUser.avatarTone}
              size="lg"
              presence={currentUser.presence}
              decorative
            />
            <div className="min-w-0">
              <p className="break-words text-title-sm font-bold text-fg-primary">{currentUser.fullName}</p>
              <p className="break-words text-caption text-fg-secondary">
                {state.profile.statusMessage || currentUser.jobTitle}
              </p>
              <p className="text-caption text-fg-secondary">{roleLabel(currentUser.role)}</p>
            </div>
            <ProfilePhotoControl avatarUrl={currentUser.avatarUrl ?? null} />
          </div>
          <NavigationList id="account-preferences" title="تنظیمات شخصی">
            <NavigationRow
              label="پروفایل من"
              detail="نام، وضعیت حضور و پیام وضعیت"
              Icon={UserIcon}
              onClick={() => open({ kind: 'profile' })}
            />
            <NavigationRow
              label="امنیت و ورود"
              Icon={ShieldIcon}
              onClick={() => open({ kind: 'security' })}
            />
            <NavigationRow
              label="ساعات کاری و پاسخ خودکار"
              Icon={ClockIcon}
              onClick={() => open({ kind: 'working-hours' })}
            />
            <NavigationRow href={workspaceRoutes.appearance} label="ظاهر شخصی" Icon={MonitorIcon} />
          </NavigationList>
          <NavigationList id="account-session" title="نشست کاربری">
            <NavigationRow
              label="خروج از حساب کاربری"
              Icon={LogoutIcon}
              danger
              onClick={() => open({ kind: 'sign-out' })}
            />
          </NavigationList>
        </div>
      </div>
    </AppShell>
  );
}

export function PersonalAppearanceScreen() {
  return (
    <AppShell>
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        <div className="mx-auto flex max-w-2xl flex-col gap-5 px-4 pb-6 pt-2 sm:px-6">
          <header className="flex flex-col gap-2">
            <SectionBackLink href={workspaceRoutes.account}>حساب من</SectionBackLink>
            <h1 className="text-heading font-bold text-fg-primary">ظاهر شخصی</h1>
          </header>
          <div className="rounded-xl border border-secondary bg-surface p-4">
            <ThemePicker section="mode" className="w-full p-0" />
          </div>
        </div>
      </div>
    </AppShell>
  );
}
