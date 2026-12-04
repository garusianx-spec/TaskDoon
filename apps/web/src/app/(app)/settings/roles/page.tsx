'use client';

import { useState } from 'react';
import type { RoleId } from '@taskin/contracts';
import { DEFAULT_PERMISSION_MATRIX, PERMISSION_ACTIONS, PERMISSION_MODULES, ROLES } from '@/data/reference';
import { useWorkspace } from '@/store/WorkspaceProvider';
import { workspaceRoleCounts } from '@/features/workspace/lib/member-counts';
import { formatCount } from '@/lib/format';
import { AppShell } from '@/components/layout/AppShell';
import { SectionBackLink } from '@/components/layout/NavigationList';
import { workspaceRoutes } from '@/lib/workspace-navigation';
import { PermissionMatrixTable } from '@/features/workspace/components/roles/PermissionMatrixTable';
import { RoleList } from '@/features/workspace/components/roles/RoleList';
import { RolePermissionsModal } from '@/features/workspace/components/roles/RolePermissionsModal';
import { Badge, Button } from '@/components/ui';
import { InfoCircleIcon, KeyIcon, RefreshIcon, ShieldIcon } from '@/components/icons';

export default function RolesSettingsPage() {
  const { state, dispatch, currentUser, isWorkspaceOwner } = useWorkspace();
  const [activeRole, setActiveRole] = useState<RoleId>('admin');
  const [modalOpen, setModalOpen] = useState(false);
  const roles = workspaceRoleCounts(state.users);

  const role = ROLES.find((entry) => entry.id === activeRole) ?? ROLES[0];
  const totalCells = PERMISSION_MODULES.length * PERMISSION_ACTIONS.length;
  const memberPermissions = state.permissions[currentUser.role].members;
  const canEditRoles = isWorkspaceOwner || (memberPermissions.view && memberPermissions.edit);
  const ownRole = ROLES.find((entry) => entry.id === currentUser.role) ?? ROLES[0];
  const ownAccess = state.permissions[currentUser.role];
  const currentRank = ROLES.find(({ id }) => id === currentUser.role)?.rank ?? Number.MAX_SAFE_INTEGER;

  if (!role || !ownRole) return null;

  return (
    <AppShell>
      <div className="h-full overflow-y-auto scrollbar-thin">
        <header className="border-b border-secondary bg-surface px-4 py-4 sm:px-6">
          <div className="mx-auto mb-1 max-w-6xl lg:hidden">
            <SectionBackLink href={workspaceRoutes.workspaceSettings}>تنظیمات فضای کاری</SectionBackLink>
          </div>
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-lg bg-brand-subtle text-fg-brand">
              <ShieldIcon size={22} variant="twotone" />
            </span>
            <div className="flex min-w-0 flex-col">
              <h1 className="text-heading-sm font-bold text-fg-primary">نقش‌ها و سطوح دسترسی</h1>
              <span className="text-caption text-fg-tertiary numeric">
                {canEditRoles
                  ? `${formatCount(ROLES.length)} نقش، ${formatCount(PERMISSION_MODULES.length)} ماژول، ${formatCount(totalCells)} دسترسی برای هر نقش`
                  : 'دسترسی‌های نقش شما در این فضای کاری'}
              </span>
            </div>

            {canEditRoles && (
              <div className="ms-auto flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  iconStart={<RefreshIcon size={16} />}
                  onClick={() =>
                    dispatch({ type: 'replace-permissions', permissions: DEFAULT_PERMISSION_MATRIX })
                  }
                >
                  بازگردانی پیش‌فرض
                </Button>
                <Button iconStart={<KeyIcon size={16} />} onClick={() => setModalOpen(true)}>
                  ویرایش پیشرفته
                </Button>
              </div>
            )}
          </div>
        </header>

        {canEditRoles ? (
          <div className="mx-auto grid max-w-6xl gap-5 p-4 sm:p-6 lg:grid-cols-[17rem_1fr]">
            <aside className="flex flex-col gap-3">
              <h2 className="text-title-sm font-semibold text-fg-primary">سلسله‌مراتب نقش‌ها</h2>
              <RoleList
                roles={roles}
                activeRole={activeRole}
                onSelect={setActiveRole}
                permissions={state.permissions}
              />

              {canEditRoles && (
                <div className="flex items-start gap-2 rounded-xl border border-secondary bg-surface p-3">
                  <InfoCircleIcon size={18} variant="twotone" className="mt-0.5 shrink-0 text-fg-brand" />
                  <p className="text-micro leading-5 text-fg-tertiary">
                    تغییرات این صفحه بلافاصله ذخیره می‌شود. برای ویرایش گروهی چند نقش و اعمال بر دپارتمان‌ها
                    از «ویرایش پیشرفته» استفاده کنید.
                  </p>
                </div>
              )}
            </aside>

            <div className="min-w-0">
              {role.locked && (
                <Badge tone="warning" size="md" className="mb-3">
                  دسترسی‌های مالک سازمان ثابت است و قابل ویرایش نیست.
                </Badge>
              )}

              <PermissionMatrixTable
                role={role}
                permissions={state.permissions}
                readOnly={!canEditRoles || (!isWorkspaceOwner && role.rank <= currentRank)}
                onToggle={(module, action, value) =>
                  dispatch({ type: 'set-permission', role: role.id, module, action, value })
                }
                onToggleModule={(module, value) =>
                  dispatch({ type: 'set-module-permissions', role: role.id, module, value })
                }
                onToggleAction={(action, value) =>
                  dispatch({ type: 'set-action-permissions', role: role.id, action, value })
                }
                onToggleRole={(value) => dispatch({ type: 'set-role-permissions', role: role.id, value })}
              />
            </div>
          </div>
        ) : (
          <section aria-labelledby="own-workspace-role" className="mx-auto max-w-3xl p-4 sm:p-6">
            <div className="rounded-xl border border-secondary bg-surface p-4 sm:p-6">
              <h2 id="own-workspace-role" className="text-title-sm font-semibold text-fg-primary">
                {ownRole.name}
              </h2>
              <p className="mt-1 text-body-sm text-fg-secondary">{ownRole.description}</p>
              <ul className="mt-4 divide-y divide-secondary">
                {PERMISSION_MODULES.map((module) => {
                  const allowed = PERMISSION_ACTIONS.filter((action) => ownAccess[module.id][action.id]);
                  if (allowed.length === 0) return null;
                  return (
                    <li key={module.id} className="py-2.5">
                      <h3 className="text-body-sm font-medium text-fg-primary">{module.name}</h3>
                      <p className="text-caption text-fg-secondary">
                        {allowed.map((action) => action.name).join('، ')}
                      </p>
                    </li>
                  );
                })}
              </ul>
              {!PERMISSION_MODULES.some((module) =>
                PERMISSION_ACTIONS.some((action) => ownAccess[module.id][action.id]),
              ) && (
                <p className="mt-4 text-body-sm text-fg-secondary">دسترسی فعالی برای این نقش وجود ندارد.</p>
              )}
            </div>
          </section>
        )}
      </div>

      <RolePermissionsModal
        open={canEditRoles && modalOpen}
        onClose={() => setModalOpen(false)}
        permissions={state.permissions}
        onChange={(permissions) => dispatch({ type: 'replace-permissions', permissions })}
        onReset={() => dispatch({ type: 'replace-permissions', permissions: DEFAULT_PERMISSION_MATRIX })}
      />
    </AppShell>
  );
}
