import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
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

import { createPublicSiteClient, PublicSiteUnavailableError } from '@/lib/public-site-fetch';
import {
  checkPublicSiteAvailability,
  resetPublicSiteAvailabilityCache,
  resolvePublicSiteApiPath,
} from '@/lib/public-site-availability';
import {
  getSiteDocument,
  getSiteDocuments,
  getSitePage,
  getSiteSettings,
  resetPublicSiteCache,
} from '@/lib/site-public';
import { resolveSiteDocument } from '@/lib/site-route';
import MarketingPage, { generateMetadata } from '@/app/(marketing)/[...slug]/page';
import { GET as getUnavailableResponse } from '@/app/api/public-unavailable/route';
import { proxy } from '@/proxy';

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

describe('site-public callers, proxy 503 rewrite, real 404, and warm stale /pricing', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetPublicSiteCache();
    resetPublicSiteAvailabilityCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('maps public routes to API paths and skips private/app prefixes and static assets', () => {
    expect(resolvePublicSiteApiPath('/')).toBe('/pages/home');
    expect(resolvePublicSiteApiPath('/pricing')).toBe('/pages/pricing');
    expect(resolvePublicSiteApiPath('/blog/post-1')).toBe('/documents/article/post-1');
    expect(resolvePublicSiteApiPath('/tasks')).toBeNull();
    expect(resolvePublicSiteApiPath('/api/health')).toBeNull();
    expect(resolvePublicSiteApiPath('/marketing/feed.png')).toBeNull();
    expect(resolvePublicSiteApiPath('/fonts/vazirmatn.woff2')).toBeNull();
    expect(resolvePublicSiteApiPath('/custom-asset.webp')).toBeNull();
  });

  it('never fetches upstream or rewrites /marketing/feed.png on 429 while /pricing still returns 503', async () => {
    const fetchSpy = vi.fn(
      async () =>
        new Response(JSON.stringify({ message: 'Too Many Requests' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '7' },
        }),
    );
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const assetRes = await proxy(new NextRequest('https://taskdoone.ir/marketing/feed.png'));
    expect(assetRes.headers.get('x-middleware-rewrite')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    const pricingRes = await proxy(new NextRequest('https://taskdoone.ir/pricing'));
    const rewriteUrl = pricingRes.headers.get('x-middleware-rewrite');
    expect(rewriteUrl).toBe('https://taskdoone.ir/api/public-unavailable?retryAfter=7');
    const pricingCalls = fetchSpy.mock.calls.filter((call) =>
      String((call as unknown[])[0]).endsWith('/pages/pricing'),
    );
    expect(pricingCalls).toHaveLength(1);

    const unavailableRes = await getUnavailableResponse(new NextRequest(rewriteUrl!));
    expect(unavailableRes.status).toBe(503);
  });

  it('throws typed PublicSiteUnavailableError on cold 429/timeout for getSitePage/getSiteDocument instead of false 404', async () => {
    globalThis.fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ message: 'Too Many Requests' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '7' },
        }),
    ) as unknown as typeof fetch;

    await expect(getSitePage('pricing')).rejects.toMatchObject({
      name: 'PublicSiteUnavailableError',
      status: 429,
      reason: 'rate_limited',
      retryAfterSeconds: 7,
    });
    await expect(getSiteDocument('article', 'intro')).rejects.toBeInstanceOf(PublicSiteUnavailableError);
    await expect(getSiteDocuments()).resolves.toEqual([]);
    await expect(getSiteSettings()).resolves.toEqual({});

    resetPublicSiteCache();
    globalThis.fetch = vi.fn(async () => {
      throw new DOMException('The operation timed out', 'TimeoutError');
    }) as unknown as typeof fetch;

    await expect(getSitePage('pricing')).rejects.toMatchObject({
      name: 'PublicSiteUnavailableError',
      status: 504,
      reason: 'timeout',
      retryAfterSeconds: 10,
    });
  });

  it('proxy + /api/public-unavailable returns HTTP 503 with Retry-After and Cache-Control: no-store on cold 429 and timeout', async () => {
    globalThis.fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ message: 'Too Many Requests' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '7' },
        }),
    ) as unknown as typeof fetch;

    const proxyRes = await proxy(new NextRequest('https://taskdoone.ir/pricing'));
    const rewriteUrl = proxyRes.headers.get('x-middleware-rewrite');
    expect(rewriteUrl).toBe('https://taskdoone.ir/api/public-unavailable?retryAfter=7');

    const unavailableRes = await getUnavailableResponse(new NextRequest(rewriteUrl!));
    expect(unavailableRes.status).toBe(503);
    expect(unavailableRes.headers.get('retry-after')).toBe('7');
    expect(unavailableRes.headers.get('cache-control')).toBe('no-store');
    expect(unavailableRes.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    const html = await unavailableRes.text();
    expect(html).toContain('محتوای این صفحه موقتاً در دسترس نیست');

    // Cold timeout -> 503 with Retry-After: 10 and Cache-Control: no-store
    resetPublicSiteCache();
    resetPublicSiteAvailabilityCache();
    globalThis.fetch = vi.fn(async () => {
      throw new DOMException('The operation timed out', 'TimeoutError');
    }) as unknown as typeof fetch;

    const timeoutProxyRes = await proxy(new NextRequest('https://taskdoone.ir/pricing'));
    const timeoutRewrite = timeoutProxyRes.headers.get('x-middleware-rewrite');
    expect(timeoutRewrite).toBe('https://taskdoone.ir/api/public-unavailable?retryAfter=10');

    const timeoutUnavailable = await getUnavailableResponse(new NextRequest(timeoutRewrite!));
    expect(timeoutUnavailable.status).toBe(503);
    expect(timeoutUnavailable.headers.get('retry-after')).toBe('10');
    expect(timeoutUnavailable.headers.get('cache-control')).toBe('no-store');
  });

  it('preserves real HTTP 404 for non-existent slugs', async () => {
    globalThis.fetch = vi.fn(async () => new Response(null, { status: 404 })) as unknown as typeof fetch;

    const availability = await checkPublicSiteAvailability('/does-not-exist');
    expect(availability).toEqual({ available: true });

    const proxyRes = await proxy(new NextRequest('https://taskdoone.ir/does-not-exist'));
    expect(proxyRes.headers.get('x-middleware-rewrite')).toBeNull();

    await expect(resolveSiteDocument('page', 'does-not-exist')).rejects.toBe(notFoundError);
    await expect(MarketingPage({ params: Promise.resolve({ slug: ['does-not-exist'] }) })).rejects.toBe(
      notFoundError,
    );
  });

  it('serves warm stale /pricing 200 content when API later returns 429', async () => {
    let nowMs = Date.parse('2026-12-05T15:00:00.000Z');
    vi.spyOn(Date, 'now').mockImplementation(() => nowMs);

    const pricingDoc = makePricingDoc();
    let rateLimited = false;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/v1/public/site/version')) {
        return new Response(JSON.stringify({ version: '1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (rateLimited) {
        return new Response(JSON.stringify({ message: 'Too Many Requests' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '5' },
        });
      }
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

    const proxyRes = await proxy(new NextRequest('https://taskdoone.ir/pricing'));
    expect(proxyRes.headers.get('x-middleware-rewrite')).toBeNull();

    const staleMeta = await generateMetadata({ params });
    expect(staleMeta.title).toEqual({ absolute: 'تعرفه‌ها | تسک‌دون' });
    const element = await MarketingPage({ params });
    expect(element).toBeTruthy();
  });

  it('shares cache and rate-limit cooldown across separate Proxy and SSR clients without globalThis', async () => {
    const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskin-public-site-xctx-'));
    let nowMs = Date.parse('2026-12-05T16:00:00.000Z');
    let rateLimited = false;
    const pricingDoc = makePricingDoc();

    const fetcher = vi.fn(async () => {
      if (rateLimited) {
        return new Response(JSON.stringify({ message: 'Too Many Requests' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '8' },
        });
      }
      return new Response(JSON.stringify(pricingDoc), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    try {
      const proxyClient = createPublicSiteClient({
        cacheDir,
        freshTtlMs: 1000,
        staleTtlMs: 60_000,
        fetcher,
        now: () => nowMs,
      });
      const ssrClient = createPublicSiteClient({
        cacheDir,
        freshTtlMs: 1000,
        staleTtlMs: 60_000,
        fetcher,
        now: () => nowMs,
      });

      const availability = await checkPublicSiteAvailability('/pricing', proxyClient);
      expect(availability).toEqual({ available: true });
      const ssrDoc = await ssrClient.publicSiteFetch<PublishedSiteDocument>('/pages/pricing');
      expect(ssrDoc?.slug).toBe('pricing');
      expect(fetcher).toHaveBeenCalledTimes(1);

      // Expire fresh TTL and trigger 429: Proxy hits upstream once and resolves stale; SSR reads stale from disk.
      nowMs += 2000;
      rateLimited = true;
      const staleAvailability = await checkPublicSiteAvailability('/pricing', proxyClient);
      expect(staleAvailability).toEqual({ available: true });
      const staleSsrDoc = await ssrClient.publicSiteFetch<PublishedSiteDocument>('/pages/pricing');
      expect(staleSsrDoc?.slug).toBe('pricing');
      expect(fetcher).toHaveBeenCalledTimes(2);

      // Cold 429 in Proxy persists cooldown to cacheDir so a fresh SSR client respects it with 0 extra fetches.
      proxyClient.clearCache();
      const freshSsrClient = createPublicSiteClient({
        cacheDir,
        freshTtlMs: 1000,
        staleTtlMs: 60_000,
        fetcher,
        now: () => nowMs,
      });
      const coldAvailability = await checkPublicSiteAvailability('/pricing', proxyClient);
      expect(coldAvailability).toEqual({
        available: false,
        retryAfterSeconds: 8,
        reason: 'rate_limited',
      });
      expect(fetcher).toHaveBeenCalledTimes(3);
      await expect(freshSsrClient.publicSiteFetch('/pages/pricing')).rejects.toBeInstanceOf(
        PublicSiteUnavailableError,
      );
      expect(fetcher).toHaveBeenCalledTimes(3);
    } finally {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  });

  it('coalesces concurrent cold misses across independent clients sharing cacheDir via lockfile', async () => {
    const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskin-public-site-lock-'));
    const pricingDoc = makePricingDoc();
    let releaseFetch!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFetch = resolve;
    });

    const fetcher = vi.fn(async () => {
      await gate;
      return new Response(JSON.stringify(pricingDoc), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    try {
      const clientA = createPublicSiteClient({ cacheDir, fetcher });
      const clientB = createPublicSiteClient({ cacheDir, fetcher });

      const pendingA = clientA.publicSiteFetch<PublishedSiteDocument>('/pages/pricing');
      const pendingB = clientB.publicSiteFetch<PublishedSiteDocument>('/pages/pricing');

      // Allow clientB to hit the lockfile wait loop before releasing the single upstream fetch.
      await new Promise((resolve) => setTimeout(resolve, 45));
      releaseFetch();

      const [resA, resB] = await Promise.all([pendingA, pendingB]);
      expect(resA?.slug).toBe('pricing');
      expect(resB?.slug).toBe('pricing');
      expect(fetcher).toHaveBeenCalledTimes(1);
    } finally {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  });

  it('waits past 2s for slow lock owner up to timeoutMs and never duplicates fetch when waiter times out', async () => {
    const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskin-public-site-slowlock-'));
    const pricingDoc = makePricingDoc();

    // 1) Slow fetch (>2s, 2100ms) with timeoutMs=3000: waiter waits past old 2s cap and shares 1 upstream hit.
    const slowFetcher = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2_100));
      return new Response(JSON.stringify(pricingDoc), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    try {
      const owner = createPublicSiteClient({ cacheDir, timeoutMs: 3_000, fetcher: slowFetcher });
      const waiter = createPublicSiteClient({ cacheDir, timeoutMs: 3_000, fetcher: slowFetcher });

      const pOwner = owner.publicSiteFetch<PublishedSiteDocument>('/pages/pricing');
      await new Promise((resolve) => setTimeout(resolve, 30));
      const pWaiter = waiter.publicSiteFetch<PublishedSiteDocument>('/pages/pricing');

      const [resOwner, resWaiter] = await Promise.all([pOwner, pWaiter]);
      expect(resOwner?.slug).toBe('pricing');
      expect(resWaiter?.slug).toBe('pricing');
      expect(slowFetcher).toHaveBeenCalledTimes(1);

      // 2) Waiter timeout while lock holder is still active: waiter must NOT call upstream.
      owner.clearCache();
      let releaseHung!: () => void;
      const hungGate = new Promise<void>((resolve) => {
        releaseHung = resolve;
      });
      const hungFetcher = vi.fn(async () => {
        await hungGate;
        return new Response(JSON.stringify(pricingDoc), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as unknown as typeof fetch;

      const hungOwner = createPublicSiteClient({ cacheDir, timeoutMs: 1_000, fetcher: hungFetcher });
      const shortWaiter = createPublicSiteClient({ cacheDir, timeoutMs: 80, fetcher: hungFetcher });

      const pHung = hungOwner.publicSiteFetch<PublishedSiteDocument>('/pages/pricing');
      await new Promise((resolve) => setTimeout(resolve, 25));
      await expect(
        shortWaiter.publicSiteFetch<PublishedSiteDocument>('/pages/pricing'),
      ).rejects.toMatchObject({
        name: 'PublicSiteUnavailableError',
        status: 504,
        reason: 'timeout',
      });
      expect(hungFetcher).toHaveBeenCalledTimes(1);

      releaseHung();
      await pHung;
      expect(hungFetcher).toHaveBeenCalledTimes(1);
    } finally {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  });

  it('refuses symlinked cacheDir and falls back safely to in-memory cache', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskin-public-site-sym-'));
    const realTarget = path.join(baseDir, 'target');
    const symlinkDir = path.join(baseDir, 'link');
    fs.mkdirSync(realTarget, { mode: 0o700 });
    fs.symlinkSync(realTarget, symlinkDir);

    const pricingDoc = makePricingDoc();
    const fetcher = vi.fn(async () => {
      return new Response(JSON.stringify(pricingDoc), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    try {
      const client = createPublicSiteClient({ cacheDir: symlinkDir, fetcher });
      const doc = await client.publicSiteFetch<PublishedSiteDocument>('/pages/pricing');
      expect(doc?.slug).toBe('pricing');
      expect(fs.readdirSync(realTarget)).toEqual([]);
    } finally {
      fs.rmSync(baseDir, { recursive: true, force: true });
    }
  });

  it('atomically evicts a stale lock across concurrent waiters with only 1 upstream fetch', async () => {
    const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskin-public-site-stale-lock-'));
    const pricingDoc = makePricingDoc();
    const apiOrigin = 'http://localhost:4000';
    const keyHash = createHash('sha256').update(`${apiOrigin}:/pages/pricing`).digest('hex');
    const lockPath = path.join(cacheDir, `${keyHash}.lock`);
    fs.writeFileSync(lockPath, '99999', { mode: 0o600 });
    const oldTime = new Date(Date.now() - 10_000);
    fs.utimesSync(lockPath, oldTime, oldTime);

    const fetcher = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return new Response(JSON.stringify(pricingDoc), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    try {
      const clients = Array.from({ length: 5 }, () =>
        createPublicSiteClient({ apiOrigin, cacheDir, timeoutMs: 1_000, fetcher }),
      );
      const results = await Promise.all(
        clients.map((client) => client.publicSiteFetch<PublishedSiteDocument>('/pages/pricing')),
      );
      expect(results.every((doc) => doc?.slug === 'pricing')).toBe(true);
      expect(fetcher).toHaveBeenCalledTimes(1);
    } finally {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  });

  it('prevents an old owner from deleting a reaped lock and recovers from a crashed reaper lock', async () => {
    const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskin-public-site-token-race-'));
    const pricingDoc = makePricingDoc();
    const apiOrigin = 'http://localhost:4000';
    const keyHash = createHash('sha256').update(`${apiOrigin}:/pages/pricing`).digest('hex');
    const lockPath = path.join(cacheDir, `${keyHash}.lock`);
    const reapPath = `${lockPath}.reap`;

    let releaseA!: () => void;
    let releaseB!: () => void;
    const gateA = new Promise<void>((resolve) => {
      releaseA = resolve;
    });
    const gateB = new Promise<void>((resolve) => {
      releaseB = resolve;
    });
    let callCount = 0;
    const fetcher = vi.fn(async () => {
      callCount += 1;
      if (callCount === 1) {
        await gateA;
      } else if (callCount === 2) {
        await gateB;
      }
      return new Response(JSON.stringify(pricingDoc), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    try {
      const ownerA = createPublicSiteClient({ apiOrigin, cacheDir, timeoutMs: 2_000, fetcher });
      const ownerB = createPublicSiteClient({ apiOrigin, cacheDir, timeoutMs: 500, fetcher });
      const ownerC = createPublicSiteClient({ apiOrigin, cacheDir, timeoutMs: 2_000, fetcher });

      const pA = ownerA.publicSiteFetch<PublishedSiteDocument>('/pages/pricing');
      await new Promise((resolve) => setTimeout(resolve, 25));
      expect(fs.existsSync(lockPath)).toBe(true);

      // Simulate ownerA pausing past stale threshold so ownerB reaps and takes over the lock.
      const staleTime = new Date(Date.now() - 10_000);
      fs.utimesSync(lockPath, staleTime, staleTime);

      const pB = ownerB.publicSiteFetch<PublishedSiteDocument>('/pages/pricing');
      await new Promise((resolve) => setTimeout(resolve, 40));
      expect(callCount).toBe(2);
      const tokenHeldByB = fs.readFileSync(lockPath, 'utf8');

      // ownerA finishes and must NOT unlink ownerB's lockfile.
      releaseA();
      await pA;
      expect(fs.existsSync(lockPath)).toBe(true);
      expect(fs.readFileSync(lockPath, 'utf8')).toBe(tokenHeldByB);

      // ownerC arrives while ownerB is still in-flight and waits on ownerB's intact lock (no 3rd fetch).
      // Clear only fresh disk entry written by A so C must rely on B's lock/fresh entry:
      const entryPath = path.join(cacheDir, `${keyHash}.json`);
      fs.rmSync(entryPath, { force: true });
      const pC = ownerC.publicSiteFetch<PublishedSiteDocument>('/pages/pricing');
      await new Promise((resolve) => setTimeout(resolve, 35));
      expect(callCount).toBe(2);

      releaseB();
      const [resB, resC] = await Promise.all([pB, pC]);
      expect(resB?.slug).toBe('pricing');
      expect(resC?.slug).toBe('pricing');
      expect(fetcher).toHaveBeenCalledTimes(2);

      // Part 2: Crashed reaper lock (.reap) + stale lock recovery without permanent fail-closed.
      ownerA.clearCache();
      fs.writeFileSync(lockPath, 'crashed-owner-token', { mode: 0o600 });
      fs.writeFileSync(reapPath, 'crashed-reaper-token', { mode: 0o600 });
      fs.utimesSync(lockPath, staleTime, staleTime);
      fs.utimesSync(reapPath, staleTime, staleTime);

      const recoveryClients = Array.from({ length: 3 }, () =>
        createPublicSiteClient({ apiOrigin, cacheDir, timeoutMs: 1_000, fetcher }),
      );
      const recovered = await Promise.all(
        recoveryClients.map((c) => c.publicSiteFetch<PublishedSiteDocument>('/pages/pricing')),
      );
      expect(recovered.every((d) => d?.slug === 'pricing')).toBe(true);
      expect(fetcher).toHaveBeenCalledTimes(3);
    } finally {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  });

  it('coalesces cold misses across separate OS child processes against a real HTTP server', async () => {
    const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskin-public-site-mp-'));
    const pricingDoc = makePricingDoc();
    let pricingHits = 0;
    const server = http.createServer(async (req, res) => {
      if (req.url === '/api/v1/public/site/version') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ version: '1' }));
        return;
      }
      if (req.url === '/api/v1/public/site/pages/pricing') {
        pricingHits += 1;
        await new Promise((resolve) => setTimeout(resolve, 120));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(pricingDoc));
        return;
      }
      res.writeHead(404).end();
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP port');

    const moduleUrl = new URL('../src/lib/public-site-fetch.ts', import.meta.url).href;
    const childScript = `
      import { createPublicSiteClient } from ${JSON.stringify(moduleUrl)};
      const client = createPublicSiteClient({
        apiOrigin: process.env.API_ORIGIN,
        cacheDir: process.env.CACHE_DIR,
      });
      const doc = await client.publicSiteFetch('/pages/pricing');
      process.stdout.write(JSON.stringify({ slug: doc?.slug ?? null }));
    `;

    try {
      const runChild = () =>
        new Promise<{ slug: string | null }>((resolve, reject) => {
          const child = spawn(process.execPath, ['--input-type=module', '-e', childScript], {
            env: {
              ...process.env,
              API_ORIGIN: `http://127.0.0.1:${address.port}`,
              CACHE_DIR: cacheDir,
            },
            stdio: ['ignore', 'pipe', 'pipe'],
          });
          let out = '';
          let err = '';
          child.stdout.on('data', (chunk) => {
            out += String(chunk);
          });
          child.stderr.on('data', (chunk) => {
            err += String(chunk);
          });
          child.on('exit', (code) => {
            if (code !== 0) {
              reject(new Error(`Child exited with ${code}: ${err}`));
              return;
            }
            resolve(JSON.parse(out) as { slug: string | null });
          });
        });

      const results = await Promise.all([runChild(), runChild(), runChild()]);
      expect(results).toEqual([{ slug: 'pricing' }, { slug: 'pricing' }, { slug: 'pricing' }]);
      expect(pricingHits).toBe(1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  });

  it('invalidates page, list, redirect, and 404 immediately on version bump, blocks stale in-flight repopulation, and survives 429', async () => {
    const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskin-public-site-version-'));
    let siteVersion = '1';
    let publishedTitle = 'عنوان اولیه';
    let isPublished = true;
    let redirectTo: string | null = null;
    let rateLimited = false;
    let releaseSlowOldFetch!: () => void;
    const slowOldGate = new Promise<void>((resolve) => {
      releaseSlowOldFetch = resolve;
    });
    let holdFirstPageFetch = false;

    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/v1/public/site/version')) {
        return new Response(JSON.stringify({ version: siteVersion }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (rateLimited) {
        return new Response(JSON.stringify({ message: 'Too Many Requests' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '5' },
        });
      }
      if (url.endsWith('/api/v1/public/site/pages/promo')) {
        if (holdFirstPageFetch) {
          holdFirstPageFetch = false;
          await slowOldGate;
        }
        if (!isPublished) {
          return new Response(null, { status: 404 });
        }
        return new Response(JSON.stringify({ ...makePricingDoc(), slug: 'promo', title: publishedTitle }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/v1/public/site/documents')) {
        const docs = isPublished ? [{ ...makePricingDoc(), slug: 'promo', title: publishedTitle }] : [];
        return new Response(JSON.stringify(docs), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/v1/public/site/redirects?fromPath=%2Fpromo')) {
        const list = redirectTo ? [{ id: 'r1', fromPath: '/promo', toPath: redirectTo, createdAt: '' }] : [];
        return new Response(JSON.stringify(list), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const client = createPublicSiteClient({ cacheDir, versionCheck: true, freshTtlMs: 15_000, fetcher });

      // 1) Initial publish cached under version 1
      const p1 = await client.publicSiteFetch<PublishedSiteDocument>('/pages/promo');
      const list1 = await client.publicSiteFetch<PublishedSiteDocument[]>('/documents');
      expect(p1?.title).toBe('عنوان اولیه');
      expect(list1).toHaveLength(1);

      // 2) Publish update bumps version to 2 -> immediate refresh across page & list without waiting 15s
      siteVersion = '2';
      publishedTitle = 'عنوان جدید منتشرشده';
      const p2 = await client.publicSiteFetch<PublishedSiteDocument>('/pages/promo');
      const list2 = await client.publicSiteFetch<PublishedSiteDocument[]>('/documents');
      expect(p2?.title).toBe('عنوان جدید منتشرشده');
      expect(list2?.[0]?.title).toBe('عنوان جدید منتشرشده');

      // 3) Version unchanged + upstream 429 -> still serves cached version 2 without hitting upstream
      rateLimited = true;
      const p2Cached = await client.publicSiteFetch<PublishedSiteDocument>('/pages/promo');
      expect(p2Cached?.title).toBe('عنوان جدید منتشرشده');
      rateLimited = false;

      // 4) In-flight pre-unpublish fetch must NOT repopulate cache after unpublish bumps version to 3
      client.clearCache();
      holdFirstPageFetch = true;
      const inFlightPreUnpublish = client.publicSiteFetch<PublishedSiteDocument>('/pages/promo');
      await new Promise((resolve) => setTimeout(resolve, 25));
      isPublished = false;
      redirectTo = '/promo-v2';
      siteVersion = '3';
      releaseSlowOldFetch();
      const postUnpublishResult = await inFlightPreUnpublish;
      expect(postUnpublishResult).toBeNull();
      // Subsequent read must also see 404 (null) and new redirect, never old published doc
      expect(await client.publicSiteFetch<PublishedSiteDocument>('/pages/promo')).toBeNull();
      const redirects = await client.publicSiteFetch<Array<{ toPath: string }>>(
        '/redirects?fromPath=%2Fpromo',
      );
      expect(redirects?.[0]?.toPath).toBe('/promo-v2');
    } finally {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  });

  it('default createPublicSiteClient() refuses stale disk fallback on 429 after unpublish and guards cold fetch concurrent with publish', async () => {
    const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskin-public-site-default-ver-'));
    let siteVersion = '1';
    let rateLimited = false;
    let title = 'نسخهٔ اول';
    let holdFirstColdFetch = false;
    let releaseColdFetch!: () => void;
    const coldGate = new Promise<void>((resolve) => {
      releaseColdFetch = resolve;
    });

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/v1/public/site/version')) {
        return new Response(JSON.stringify({ version: siteVersion }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (rateLimited) {
        return new Response(JSON.stringify({ message: 'Too Many Requests' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '5' },
        });
      }
      if (url.endsWith('/api/v1/public/site/pages/promo')) {
        if (holdFirstColdFetch) {
          holdFirstColdFetch = false;
          await coldGate;
        }
        return new Response(JSON.stringify({ ...makePricingDoc(), slug: 'promo', title }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    }) as unknown as typeof fetch;

    try {
      // 1) Default client (no explicit versionCheck option) caches version 1, then unpublish bumps version to 2 + 429:
      // resolveFromStale must NOT resurrect version 1 from disk.
      const defaultClient = createPublicSiteClient({ cacheDir });
      const initial = await defaultClient.publicSiteFetch<PublishedSiteDocument>('/pages/promo');
      expect(initial?.title).toBe('نسخهٔ اول');

      siteVersion = '2';
      rateLimited = true;
      await expect(
        defaultClient.publicSiteFetch<PublishedSiteDocument>('/pages/promo'),
      ).rejects.toMatchObject({
        name: 'PublicSiteUnavailableError',
        status: 429,
      });

      // 2) Cold fetch concurrent with publish on a brand-new default client: must NOT cache old version 2 response.
      rateLimited = false;
      defaultClient.clearCache();
      const freshDefaultClient = createPublicSiteClient({ cacheDir });
      holdFirstColdFetch = true;
      const coldPromise = freshDefaultClient.publicSiteFetch<PublishedSiteDocument>('/pages/promo');
      await new Promise((resolve) => setTimeout(resolve, 25));

      title = 'عنوان پس از انتشار هم‌زمان';
      siteVersion = '3';
      releaseColdFetch();

      const resolved = await coldPromise;
      expect(resolved?.title).toBe('عنوان پس از انتشار هم‌زمان');
      // Subsequent read uses newly cached version 3 title, never stale version 2.
      expect((await freshDefaultClient.publicSiteFetch<PublishedSiteDocument>('/pages/promo'))?.title).toBe(
        'عنوان پس از انتشار هم‌زمان',
      );
    } finally {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  });

  it('bypasses warm/stale cache when /version is unreachable: serves live response or fails closed with 503', async () => {
    const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskin-public-site-ver-down-'));
    let versionAvailable = true;
    let upstreamMode: 'published' | 'unpublished_404' | 'rate_limited' = 'published';

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/v1/public/site/version')) {
        if (!versionAvailable) {
          return new Response('version unavailable', { status: 503 });
        }
        return new Response(JSON.stringify({ version: '1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (upstreamMode === 'rate_limited') {
        return new Response(JSON.stringify({ message: 'Too Many Requests' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '5' },
        });
      }
      if (upstreamMode === 'unpublished_404') {
        return new Response(null, { status: 404 });
      }
      if (url.endsWith('/api/v1/public/site/pages/promo')) {
        return new Response(JSON.stringify({ ...makePricingDoc(), slug: 'promo', title: 'منتشرشده' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    }) as unknown as typeof fetch;

    try {
      const client = createPublicSiteClient({ cacheDir });
      expect((await client.publicSiteFetch<PublishedSiteDocument>('/pages/promo'))?.title).toBe('منتشرشده');

      // /version becomes unreachable and page was unpublished (404): must NOT serve warm cache, must return live 404 (null).
      versionAvailable = false;
      upstreamMode = 'unpublished_404';
      expect(await client.publicSiteFetch<PublishedSiteDocument>('/pages/promo')).toBeNull();

      // /version is unreachable and upstream returns 429: must NOT serve unverified stale cache, must throw (503 in proxy).
      upstreamMode = 'rate_limited';
      await expect(client.publicSiteFetch<PublishedSiteDocument>('/pages/promo')).rejects.toMatchObject({
        name: 'PublicSiteUnavailableError',
        status: 429,
      });
    } finally {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  });
});
