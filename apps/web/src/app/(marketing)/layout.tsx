import type { ReactNode } from 'react';
import type { PublishedSiteDocument } from '@taskin/contracts';
import { getSiteDocuments, getSiteSettings, publicSiteFetch } from '@/lib/site-public';
import { asText, siteLinks } from '@/lib/site-utils';
import { PublicSurface } from '@/components/public/PublicSurface';
import { MarketingHeader } from '@/features/marketing/components/MarketingHeader';
import { usesRedesignedHome } from '@/features/marketing/home/default-home';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import '@/features/marketing/components/marketing.css';
import '@/features/marketing/components/homepage.css';
import '@/features/marketing/components/blog.css';

export const dynamic = 'force-dynamic';

export default async function MarketingLayout({ children }: { children: ReactNode }) {
  const [settings, navigation, pages, redesignedHome] = await Promise.all([
    getSiteSettings(),
    publicSiteFetch<PublishedSiteDocument>('/navigation'),
    getSiteDocuments('page'),
    usesRedesignedHome(),
  ]);
  const data = navigation?.data ?? {};
  // Draft policies retain their existing approval workflow and are not dead public links.
  const available = (value: unknown) =>
    siteLinks(value).filter(
      (link) =>
        !['/terms', '/privacy'].includes(link.href) || pages.some((page) => `/${page.slug}` === link.href),
    );
  return (
    <PublicSurface className="marketing-site">
      <a href="#marketing-main" className="focusable-sr-only">
        رفتن به محتوای اصلی
      </a>
      <MarketingHeader
        links={available(data.header)}
        redesignedHome={redesignedHome}
        cta={siteLinks([settings.headerCta ?? settings.primaryCta])[0] ?? null}
        siteName={asText(settings.siteName, 'تسک‌دون')}
        logo={settings.logo}
      />
      <main id="marketing-main" tabIndex={-1}>
        {children}
      </main>
      <MarketingFooter settings={settings} links={available(data.footer)} social={siteLinks(data.social)} />
    </PublicSurface>
  );
}
