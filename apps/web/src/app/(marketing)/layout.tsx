import type { ReactNode } from 'react';
import type { PublishedSiteDocument } from '@taskin/contracts';
import { getSiteDocuments, getSiteSettings, publicSiteFetch } from '@/lib/site-public';
import { asText, siteLinks } from '@/lib/site-utils';
import { MarketingSurface } from '@/features/marketing/components/MarketingSurface';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import '@/features/marketing/components/marketing.css';
import '@/features/marketing/components/homepage.css';
import '@/features/marketing/components/blog.css';
import '@/features/marketing/components/pricing.css';

export const dynamic = 'force-dynamic';

export default async function MarketingLayout({ children }: { children: ReactNode }) {
  const [settings, navigation, pages] = await Promise.all([
    getSiteSettings(),
    publicSiteFetch<PublishedSiteDocument>('/navigation', { fallbackOnColdError: null }),
    getSiteDocuments('page'),
  ]);
  const data = navigation?.data ?? {};
  // Draft policies retain their existing approval workflow and are not dead public links.
  const available = (value: unknown) =>
    siteLinks(value).filter(
      (link) =>
        !['/terms', '/privacy'].includes(link.href) || pages.some((page) => `/${page.slug}` === link.href),
    );
  return (
    <MarketingSurface
      header={{
        links: available(data.header),
        cta: siteLinks([settings.headerCta ?? settings.primaryCta])[0] ?? null,
        siteName: asText(settings.siteName, 'تسک‌دون'),
        logo: settings.logo,
      }}
    >
      <main id="marketing-main" tabIndex={-1}>
        {children}
      </main>
      <MarketingFooter settings={settings} links={available(data.footer)} social={siteLinks(data.social)} />
    </MarketingSurface>
  );
}
