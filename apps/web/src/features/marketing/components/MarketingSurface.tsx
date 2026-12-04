'use client';

import { useState, type ComponentProps, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { PublicSurface } from '@/components/public/PublicSurface';
import { MarketingHeader } from './MarketingHeader';

type PricingTheme = 'light' | 'dark';
type Header = ComponentProps<typeof MarketingHeader>;

export function MarketingSurface({ children, header }: { children: ReactNode; header: Header }) {
  const pricing = usePathname() === '/pricing';
  const [theme, setTheme] = useState<PricingTheme>('dark');
  return (
    <PublicSurface className="marketing-site" theme={pricing ? theme : 'dark'}>
      <a href="#marketing-main" className="focusable-sr-only">
        رفتن به محتوای اصلی
      </a>
      <MarketingHeader
        {...header}
        {...(pricing
          ? { theme, onToggleTheme: () => setTheme((current) => (current === 'dark' ? 'light' : 'dark')) }
          : {})}
      />
      {children}
    </PublicSurface>
  );
}
