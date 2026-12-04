'use client';

import { useState } from 'react';
import { useResetOnOpen } from '@/hooks/useResetOnOpen';
import { problemMessage } from '@/lib/api-problem';
import type { User, Workspace } from '@taskin/contracts';
import { formatCount } from '@/lib/format';
import { Badge, Button, Input, Modal } from '@/components/ui';
import { CrownIcon, GridIcon, LockIcon, TrashIcon } from '@/components/icons';
import { WorkspaceAvatar } from '@/features/workspace/components/WorkspaceAvatar';
import { WorkspaceLogoUpload } from '@/features/workspace/components/WorkspaceLogoUpload';

export interface WorkspaceSettingsModalProps {
  readonly open: boolean;
  readonly workspace: Workspace;
  readonly owner: User | undefined;
  readonly isOwner: boolean;
  readonly onRename?: (name: string) => Promise<void>;
  readonly onClose: () => void;
  readonly onRequestDelete: () => void;
  readonly onSaveIcon?: (file: File | null) => Promise<void>;
}

/** Workspace overview with an Owner-only danger zone for deletion. */
export function WorkspaceSettingsModal({
  open,
  workspace,
  owner,
  isOwner,
  onRename,
  onClose,
  onRequestDelete,
  onSaveIcon,
}: WorkspaceSettingsModalProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(workspace.name);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  useResetOnOpen(open, () => {
    setEditing(false);
    setError(undefined);
  });
  const lockedReason = isOwner
    ? null
    : `فقط مالک فضای کاری${owner ? ` (${owner.fullName})` : ''} می‌تواند آن را حذف کند.`;

  async function rename() {
    if (!onRename || saving) return;
    const next = name.trim();
    if (!next) {
      setError('نام فضای کاری را وارد کنید.');
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      if (next !== workspace.name) await onRename(next);
      setEditing(false);
    } catch (reason) {
      setError(problemMessage(reason, 'ذخیرهٔ نام فضای کاری ممکن نشد.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      size="md"
      title="تنظیمات فضای کاری"
      icon={<GridIcon size={20} />}
      footer={
        <Button variant="secondary" className="min-h-11" onClick={onClose} disabled={saving}>
          بستن
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <section className="flex items-center gap-4 rounded-xl border border-secondary bg-sunken p-4">
          <WorkspaceAvatar workspace={workspace} size="lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {editing ? (
              <form
                className="flex flex-col gap-2"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  void rename();
                }}
              >
                <Input
                  label="نام فضای کاری"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setError(undefined);
                  }}
                  maxLength={40}
                  required
                  className="min-h-11"
                  error={error}
                  autoFocus
                  disabled={saving}
                />
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" className="min-h-11" loading={saving}>
                    ذخیره
                  </Button>
                  <Button
                    variant="secondary"
                    className="min-h-11"
                    disabled={saving}
                    onClick={() => setEditing(false)}
                  >
                    انصراف
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 break-words text-title font-bold text-fg-primary">
                  {workspace.name}
                </span>
                {onRename && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="min-h-11"
                    onClick={() => {
                      setName(workspace.name);
                      setError(undefined);
                      setEditing(true);
                    }}
                  >
                    ویرایش نام
                  </Button>
                )}
              </div>
            )}
            {workspace.description && (
              <span className="text-caption text-fg-tertiary">{workspace.description}</span>
            )}
            <span className="flex flex-wrap items-center gap-2 text-micro text-fg-tertiary numeric">
              {`${formatCount(workspace.memberCount)} عضو، طرح ${workspace.plan}`}
              {owner && (
                <Badge tone="neutral" size="sm" iconStart={<CrownIcon size={11} />}>
                  {`مالک: ${owner.fullName}`}
                </Badge>
              )}
            </span>
            {open && onSaveIcon && (
              <WorkspaceLogoUpload
                key={workspace.id}
                hasIcon={Boolean(workspace.iconUrl)}
                onSave={onSaveIcon}
              />
            )}
          </div>
        </section>

        <section
          aria-labelledby="workspace-danger"
          className="flex flex-col gap-3 rounded-xl border border-status-blocked-line bg-status-blocked-subtle/40 p-4"
        >
          <h3 id="workspace-danger" className="text-title-sm font-semibold text-status-blocked">
            منطقه خطر
          </h3>
          <p className="text-caption text-fg-secondary">
            حذف فضای کاری همه وظایف، گفتگوها، یادداشت‌ها و رویدادهای آن را برای همه اعضا برای همیشه پاک
            می‌کند.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="destructive"
              size="sm"
              iconStart={<TrashIcon size={16} />}
              disabled={lockedReason !== null || saving}
              className="min-h-11"
              aria-describedby={lockedReason ? 'workspace-delete-locked' : undefined}
              onClick={onRequestDelete}
            >
              حذف فضای کاری
            </Button>
            {lockedReason && (
              <span
                id="workspace-delete-locked"
                className="inline-flex items-center gap-1.5 text-caption text-fg-tertiary"
              >
                <LockIcon size={14} />
                {lockedReason}
              </span>
            )}
          </div>
        </section>
      </div>
    </Modal>
  );
}
