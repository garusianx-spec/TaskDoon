'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { SiteLink as SiteLinkType } from '@taskin/contracts';
import { MarketingLogo } from '@/features/marketing/components/MarketingLogo';
import { SiteLink, Arrow } from '@/features/marketing/components/SiteLink';
import { trackCtaClick } from '@/lib/analytics';

const homeLinks = [
  { href: '#home-features', label: 'امکانات' },
  { href: '#home-pricing', label: 'تعرفه‌ها' },
  { href: '/blog', label: 'وبلاگ' },
  { href: '#home-faq', label: 'سوالات متداول' },
];

export function MarketingHeader({
  links,
  cta,
  siteName,
  logo,
  redesignedHome,
}: {
  links: SiteLinkType[];
  cta: SiteLinkType | null;
  siteName: string;
  logo?: unknown;
  redesignedHome: boolean;
}) {
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const open = drawerPath === pathname;
  const isHome = pathname === '/' && redesignedHome;
  const navigation = isHome ? homeLinks : links;
  const primary = isHome ? { href: '/feed', label: 'شروع رایگان' } : cta;
  const primaryHref = primary?.href === '/feed' ? '/feed?intent=signup' : primary?.href;
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <header
      className={`marketing-header ${scrolled ? 'is-scrolled' : ''}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          setDrawerPath(null);
          toggle.current?.focus();
        }
      }}
    >
      <div className="marketing-container marketing-header-inner">
        <SiteLink href="/" className="marketing-brand" aria-label={`${siteName}، صفحه اصلی`}>
          <MarketingLogo name={siteName} value={logo} />
        </SiteLink>
        <nav className="marketing-desktop-nav" aria-label="ناوبری اصلی">
          {navigation.map((link, i) => (
            <SiteLink
              key={`${link.href}-${i}`}
              href={link.href}
              aria-current={pathname === link.href ? 'page' : undefined}
              className={`marketing-nav-link ${pathname === link.href ? 'is-current' : ''}`}
            >
              {link.label}
            </SiteLink>
          ))}
        </nav>
        <div className="marketing-header-actions">
          {(isHome || primary?.href !== '/feed') && (
            <SiteLink href="/feed" className="marketing-login">
              {isHome ? 'ورود / ثبت‌نام' : 'ورود'}
            </SiteLink>
          )}
          {primary && (
            <SiteLink
              href={primaryHref}
              className="marketing-button marketing-button-primary marketing-header-cta shrink-0 whitespace-nowrap"
              onClick={() => {
                trackCtaClick('header', primary.label, primaryHref ?? primary.href);
              }}
            >
              {primary.label}
              <Arrow />
            </SiteLink>
          )}
          <button
            ref={toggle}
            type="button"
            className="marketing-menu-toggle"
            aria-label={open ? 'بستن فهرست' : 'باز کردن فهرست'}
            aria-expanded={open}
            aria-controls="marketing-mobile-navigation"
            onClick={() => setDrawerPath(open ? null : pathname)}
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-6">
              <path
                d={open ? 'm6 6 12 12M6 18 18 6' : 'M4 6h16M4 12h16M4 18h16'}
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </div>
      <div className={`marketing-mobile-shell ${open ? 'is-open' : ''}`} inert={!open}>
        <nav
          id="marketing-mobile-navigation"
          aria-label="ناوبری موبایل"
          className="marketing-mobile-nav"
          onClick={() => setDrawerPath(null)}
        >
          {navigation.map((link, i) => (
            <SiteLink key={`${link.href}-${i}`} href={link.href} className="marketing-nav-link">
              {link.label}
            </SiteLink>
          ))}
          {isHome && (
            <SiteLink href="/feed" className="marketing-nav-link">
              ورود / ثبت‌نام
            </SiteLink>
          )}
          {primary && (
            <SiteLink href={primaryHref} className="marketing-button marketing-button-primary">
              {primary.label}
              <Arrow />
            </SiteLink>
          )}
        </nav>
      </div>
    </header>
  );
}
