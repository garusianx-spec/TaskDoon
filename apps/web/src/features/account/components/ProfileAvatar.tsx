import { Avatar } from '@/components/ui';
import type { AvatarProps } from '@/components/ui/Avatar';

export function ProfileAvatar({ avatarUrl, ...props }: AvatarProps & { readonly avatarUrl: string | null }) {
  return (
    <span className="relative isolate inline-flex shrink-0 [&_[role=status]]:z-10">
      <Avatar {...props} />
      {avatarUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- signed object storage URL
        <img
          src={avatarUrl}
          alt=""
          className="pointer-events-none absolute inset-0 size-full rounded-full object-cover"
        />
      )}
    </span>
  );
}
