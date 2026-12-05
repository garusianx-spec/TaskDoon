import 'server-only';
import { cache } from 'react';
import type { Metadata } from 'next';
import type { PublishedSiteDocument, SiteDocumentKind } from '@taskin/contracts';
import { asText, siteHref, sitePath } from '@/lib/site-utils';
import { createPublicSiteClient, type PublicSiteRequestOptions } from '@/lib/public-site-fetch';

const globalForPublicSite = globalThis as typeof globalThis & {
  __taskinPublicSiteClient?: ReturnType<typeof createPublicSiteClient>;
};

const defaultPublicSiteClient =
  globalForPublicSite.__taskinPublicSiteClient ??
  (globalForPublicSite.__taskinPublicSiteClient = createPublicSiteClient());

export function resetPublicSiteCache() {
  defaultPublicSiteClient.clearCache();
}

/** Short-TTL + stale-on-error + in-flight coalescing prevents SSR bursts from tripping API rate limits. */
export async function publicSiteFetch<T>(
  path: string,
  options?: PublicSiteRequestOptions<T>,
): Promise<T | null> {
  return defaultPublicSiteClient.publicSiteFetch<T>(path, options);
}

export async function getSiteDocuments(kind?: SiteDocumentKind): Promise<PublishedSiteDocument[]> {
  return (
    (await publicSiteFetch<PublishedSiteDocument[]>(`/documents${kind ? `?kind=${kind}` : ''}`, {
      fallbackOnColdError: null,
    })) ?? []
  );
}

export async function getSitePage(slug: string): Promise<PublishedSiteDocument | null> {
  return publicSiteFetch<PublishedSiteDocument>(`/pages/${encodeURIComponent(slug)}`);
}

export async function getSiteDocument(
  kind: SiteDocumentKind,
  slug: string,
): Promise<PublishedSiteDocument | null> {
  return publicSiteFetch<PublishedSiteDocument>(`/documents/${kind}/${encodeURIComponent(slug)}`);
}

export const getSiteSettings = cache(async () => {
  const document = await publicSiteFetch<PublishedSiteDocument>('/settings', {
    fallbackOnColdError: null,
  });
  return document?.data ?? {};
});

export function siteOrigin(settings: Record<string, unknown>): string {
  const fallback = process.env.NODE_ENV === 'production' ? 'https://taskdoone.ir' : 'http://localhost:3000';
  const candidate = process.env.SITE_URL || asText(settings.siteUrl) || fallback;
  try {
    const url = new URL(candidate);
    if (!['https:', 'http:'].includes(url.protocol)) throw new Error('invalid site origin');
    return url.origin;
  } catch {
    return fallback;
  }
}

export async function siteMetadata(document: PublishedSiteDocument | null): Promise<Metadata> {
  if (!document) return { title: 'صفحه پیدا نشد', robots: { index: false, follow: false } };
  const settings = await getSiteSettings();
  const origin = siteOrigin(settings);
  const path = sitePath(document) ?? '/';
  const canonical = safeCanonical(document.seo.canonical, origin, path);
  const title = document.seo.title || document.title;
  const description = document.seo.description || document.description;
  const image = document.seo.ogImage || asText(settings.defaultOgImage);
  const twitterImage = document.seo.twitterImage || image;
  const verification = asText(settings.searchConsoleVerification);
  const favicon = siteHref(settings.favicon);
  return {
    metadataBase: new URL(origin),
    title: { absolute: title },
    description,
    ...(/^[A-Za-z0-9_-]{10,200}$/.test(verification) ? { verification: { google: verification } } : {}),
    ...(favicon ? { icons: { icon: favicon } } : {}),
    alternates: { canonical },
    robots: { index: !document.seo.noIndex, follow: true },
    openGraph: {
      type: document.kind === 'article' ? 'article' : 'website',
      locale: 'fa_IR',
      siteName: asText(settings.siteName, 'تسک‌دون'),
      url: canonical,
      title: document.seo.ogTitle || title,
      description: document.seo.ogDescription || description,
      ...(image ? { images: [{ url: image, alt: document.title }] } : {}),
      ...(document.kind === 'article'
        ? { publishedTime: document.publishedAt, modifiedTime: document.updatedAt }
        : {}),
    },
    twitter: {
      card: twitterImage ? 'summary_large_image' : 'summary',
      title: document.seo.twitterTitle || title,
      description: document.seo.twitterDescription || description,
      ...(twitterImage ? { images: [twitterImage] } : {}),
    },
  };
}

export function safeCanonical(value: unknown, origin: string, path: string): string {
  if (typeof value === 'string') {
    try {
      const url = new URL(value, origin);
      if (url.origin === origin && !url.search && !url.hash) return url.href;
    } catch {
      /* Fall back to the document's public URL. */
    }
  }
  return new URL(path, origin).href;
}
