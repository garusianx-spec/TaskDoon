'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { useLive } from '@/store/WorkspaceProvider';
import { problemMessage } from '@/lib/api-problem';
import { WORKSPACE_ICON_TYPES, workspaceIconError } from '@/features/workspace/lib/workspace-icon';

export function ProfilePhotoControl({ avatarUrl }: { readonly avatarUrl: string | null }) {
  const live = useLive();
  const picker = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  if (!live) return null;

  async function upload(file: File) {
    if (!live || busy.current) return;
    setSaved(false);
    const invalid = workspaceIconError(file);
    setError(invalid ?? '');
    if (invalid) return;

    busy.current = true;
    setUploading(true);
    try {
      await live.store.uploadProfilePhoto(file);
      setSaved(true);
    } catch (failure) {
      setError(problemMessage(failure, 'بارگذاری عکس پروفایل ممکن نشد. دوباره تلاش کنید.'));
    } finally {
      busy.current = false;
      setUploading(false);
    }
  }

  const label = avatarUrl ? 'تغییر عکس پروفایل' : 'بارگذاری عکس پروفایل';
  return (
    <div className="ms-auto flex w-full flex-col items-start gap-1 sm:w-auto">
      <Button
        variant="secondary"
        className="min-h-11"
        loading={uploading}
        onClick={() => picker.current?.click()}
      >
        {uploading ? 'در حال بارگذاری عکس…' : label}
      </Button>
      <input
        ref={picker}
        type="file"
        hidden
        aria-label={label}
        accept={WORKSPACE_ICON_TYPES.join(',')}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void upload(file);
        }}
      />
      {error && (
        <p role="alert" className="text-caption text-status-blocked">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-caption text-status-done">
          عکس پروفایل به‌روز شد.
        </p>
      )}
    </div>
  );
}
