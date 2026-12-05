import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublishedSiteDocument } from '@taskin/contracts';

const notFoundError = Object.assign(new Error('NEXT_NOT_FOUND'), { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });

vi.mock('server-only', () => ({}));
vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  };
});
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw notFoundError;
  }),
  permanentRedirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

import {
  getSiteDocument,
  getSiteDocuments,
  getSitePage,
  getSiteSettings,
  resetPublicSiteCache,
} from '@/lib/site-public';
import { resolveSiteDocument } from '@/lib/site-route';
import MarketingPage, { generateMetadata } from '@/app/(marketing)/[...slug]/page';

function makePricingDoc(): PublishedSiteDocument {
  return {
    id: 'doc-pricing',
    kind: 'page',
    slug: 'pricing',
    title: 'تعرفه‌های تسک‌دون',
    description: 'پلن‌های قیمت‌گذاری',
    publishedAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    version: 1,
    sections: [],
    seo: {
      title: 'تعرفه‌ها | تسک‌دون',
      description: 'پلن‌های قیمت‌گذاری',
      noIndex: false,
    },
    data: { template: 'pricing' },
  };
}

describe('site-public callers and /pricing route cold 429/timeout regression', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetPublicSiteCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('getSitePage, getSiteDocument, getSiteDocuments, and getSiteSettings return safe fallbacks on cold 429', async () => {
    globalThis.fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ message: 'Too Many Requests' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '5' },
        }),
    ) as unknown as typeof fetch;

    await expect(getSitePage('pricing')).resolves.toBeNull();
    await expect(getSiteDocument('article', 'intro')).resolves.toBeNull();
    await expect(getSiteDocuments()).resolves.toEqual([]);
    await expect(getSiteSettings()).resolves.toEqual({});
  });

  it('getSitePage and getSiteDocument return null instead of throwing 500 on cold timeout', async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new DOMException('The operation timed out', 'TimeoutError');
    }) as unknown as typeof fetch;

    await expect(getSitePage('pricing')).resolves.toBeNull();
    await expect(getSiteDocument('feature', 'boards')).resolves.toBeNull();
  });

  it('app/(marketing)/[...slug]/page.tsx does not throw 500 on cold 429 for /pricing', async () => {
    globalThis.fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ message: 'Too Many Requests' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '5' },
        }),
    ) as unknown as typeof fetch;

    const params = Promise.resolve({ slug: ['pricing'] });
    const metadata = await generateMetadata({ params });
    expect(metadata).toMatchObject({ title: 'صفحه پیدا نشد', robots: { index: false, follow: false } });

    await expect(resolveSiteDocument('page', 'pricing')).rejects.toBe(notFoundError);
    await expect(MarketingPage({ params })).rejects.toBe(notFoundError);
  });

  it('app/(marketing)/[...slug]/page.tsx serves warm stale /pricing 200 content when API later returns 429', async () => {
    let nowMs = Date.parse('2026-12-05T15:00:00.000Z');
    vi.spyOn(Date, 'now').mockImplementation(() => nowMs);

    const pricingDoc = makePricingDoc();
    let rateLimited = false;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (rateLimited) {
        return new Response(JSON.stringify({ message: 'Too Many Requests' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '5' },
        });
      }
      const url = String(input);
      if (url.endsWith('/pages/pricing')) {
        return new Response(JSON.stringify(pricingDoc), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/documents')) {
        return new Response(JSON.stringify([pricingDoc]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/settings')) {
        return new Response(
          JSON.stringify({ ...pricingDoc, slug: 'settings', data: { siteName: 'تسک‌دون' } }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }
      return new Response(null, { status: 404 });
    }) as unknown as typeof fetch;

    const params = Promise.resolve({ slug: ['pricing'] });
    await generateMetadata({ params });
    await MarketingPage({ params });

    // Expire fresh TTL (15s) and simulate upstream 429.
    nowMs += 16_000;
    rateLimited = true;

    const staleMeta = await generateMetadata({ params });
    expect(staleMeta.title).toEqual({ absolute: 'تعرفه‌ها | تسک‌دون' });
    const element = await MarketingPage({ params });
    expect(element).toBeTruthy();
  });
});
