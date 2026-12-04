import type { ReactNode } from 'react';
import './public.css';

/** A brand surface without mutating the persisted workspace theme or the document. */
export function PublicSurface({
  children,
  className = '',
  theme = 'dark',
}: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly theme?: 'light' | 'dark';
}) {
  return (
    <div className={`public-surface ${className}`} data-theme={theme} data-accent="indigo">
      {children}
    </div>
  );
}
