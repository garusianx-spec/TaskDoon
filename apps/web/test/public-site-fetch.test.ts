import http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPublicSiteClient, PublicSiteUnavailableError } from '@/lib/public-site-fetch';

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('public-site-fetch cache, coalescing, and 429/timeout fallback', () => {
  const servers: http.Server[] = [];

  afterEach(async () => {
    await Promise.all(
      servers.splice(0).map(
        (server) =>
          new Promise<void>((resolve) => {
            server.close(() => resolve());
          }),
      ),
    );
  });

  it('serves 200 from upstream, caches within freshTtlMs, and refreshes after expiry', async () => {
    let clock = 1_000;
    let calls = 0;
    const fetcher = vi.fn(async () => {
      calls += 1;
      return jsonResponse({ slug: 'pricing', version: calls });
    }) as unknown as typeof fetch;

    const client = createPublicSiteClient({
      apiOrigin: 'http://api.local',
      freshTtlMs: 15_000,
      fetcher,
      now: () => clock,
    });

    const first = await client.publicSiteFetch<{ slug: string; version: number }>('/pages/pricing');
    const second = await client.publicSiteFetch<{ slug: string; version: number }>('/pages/pricing');
    expect(first).toEqual({ slug: 'pricing', version: 1 });
    expect(second).toEqual({ slug: 'pricing', version: 1 });
    expect(calls).toBe(1);

    clock += 16_000;
    const third = await client.publicSiteFetch<{ slug: string; version: number }>('/pages/pricing');
    expect(third).toEqual({ slug: 'pricing', version: 2 });
    expect(calls).toBe(2);
  });

  it('caches 404 as null and handles empty 200 bodies', async () => {
    let clock = 1_000;
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response('', { status: 200 })) as unknown as typeof fetch;

    const client = createPublicSiteClient({
      apiOrigin: 'http://api.local',
      notFoundTtlMs: 5_000,
      fetcher,
      now: () => clock,
    });

    expect(await client.publicSiteFetch('/pages/missing')).toBeNull();
    expect(await client.publicSiteFetch('/pages/missing')).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);

    expect(await client.publicSiteFetch('/pages/empty')).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('coalesces concurrent requests for the same path into a single upstream fetch', async () => {
    let releaseFetch!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFetch = resolve;
    });
    const fetcher = vi.fn(async () => {
      await gate;
      return jsonResponse({ slug: 'pricing', title: 'تعرفه‌ها' });
    }) as unknown as typeof fetch;

    const client = createPublicSiteClient({
      apiOrigin: 'http://api.local',
      fetcher,
    });

    const pending = Array.from({ length: 25 }, () =>
      client.publicSiteFetch<{ slug: string; title: string }>('/pages/pricing'),
    );
    expect(client.getInFlightCount()).toBe(1);
    releaseFetch();

    const results = await Promise.all(pending);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(client.getInFlightCount()).toBe(0);
    for (const item of results) {
      expect(item).toEqual({ slug: 'pricing', title: 'تعرفه‌ها' });
    }
  });

  it('serves stale cached 200 data on 429 and respects Retry-After cooldown without hitting upstream', async () => {
    let clock = 10_000;
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ slug: 'pricing', plan: 'pro' }))
      .mockResolvedValueOnce(jsonResponse({ message: 'Too many requests' }, 429, { 'Retry-After': '5' }))
      .mockResolvedValueOnce(jsonResponse({ slug: 'pricing', plan: 'pro-v2' })) as unknown as typeof fetch;

    const client = createPublicSiteClient({
      apiOrigin: 'http://api.local',
      freshTtlMs: 1_000,
      staleTtlMs: 60_000,
      cooldownOnErrorMs: 0,
      fetcher,
      now: () => clock,
    });

    expect(await client.publicSiteFetch('/pages/pricing')).toEqual({ slug: 'pricing', plan: 'pro' });

    // Fresh TTL expires; upstream responds 429 -> must return stale 200 data, not throw.
    clock += 2_000;
    expect(await client.publicSiteFetch('/pages/pricing')).toEqual({ slug: 'pricing', plan: 'pro' });
    expect(fetcher).toHaveBeenCalledTimes(2);

    // During 5s Retry-After cooldown, must NOT call upstream at all.
    clock += 2_000;
    expect(await client.publicSiteFetch('/pages/pricing')).toEqual({ slug: 'pricing', plan: 'pro' });
    expect(fetcher).toHaveBeenCalledTimes(2);

    // After cooldown expires, upstream recovers with 200.
    clock += 4_000;
    expect(await client.publicSiteFetch('/pages/pricing')).toEqual({ slug: 'pricing', plan: 'pro-v2' });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('serves stale cached 200 data on timeout and 5xx, and returns fallback on cold error when configured', async () => {
    let clock = 1_000;
    const timeoutErr = new DOMException('The operation timed out', 'TimeoutError');
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ slug: 'pricing', ok: true }))
      .mockRejectedValueOnce(timeoutErr)
      .mockResolvedValueOnce(new Response('bad gateway', { status: 502 }))
      .mockRejectedValueOnce(timeoutErr)
      .mockRejectedValueOnce(new Error('ECONNREFUSED')) as unknown as typeof fetch;

    const client = createPublicSiteClient({
      apiOrigin: 'http://api.local',
      freshTtlMs: 1_000,
      staleTtlMs: 60_000,
      cooldownOnErrorMs: 0,
      fetcher,
      now: () => clock,
    });

    expect(await client.publicSiteFetch('/pages/pricing')).toEqual({ slug: 'pricing', ok: true });

    clock += 2_000;
    expect(await client.publicSiteFetch('/pages/pricing')).toEqual({ slug: 'pricing', ok: true });

    clock += 2_000;
    expect(await client.publicSiteFetch('/pages/pricing')).toEqual({ slug: 'pricing', ok: true });

    // Cold path with fallbackOnColdError returns null instead of throwing 500; without fallback throws typed error.
    const coldResults = await Promise.allSettled([
      client.publicSiteFetch('/documents', { fallbackOnColdError: null }),
      client.publicSiteFetch('/documents'),
    ]);
    expect(coldResults[0]).toEqual({ status: 'fulfilled', value: null });
    expect(coldResults[1].status).toBe('rejected');
    if (coldResults[1].status === 'rejected') {
      expect(coldResults[1].reason).toBeInstanceOf(PublicSiteUnavailableError);
      expect(coldResults[1].reason).toMatchObject({ status: 504, reason: 'timeout' });
    }
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(await client.publicSiteFetch('/settings', { fallbackOnColdError: null })).toBeNull();
  });

  it('integration: real HTTP server coalesces concurrent 200s and survives 429 + timeout via stale cache', async () => {
    let mode: 'ok' | 'rate_limit' | 'timeout' = 'ok';
    let serverHits = 0;

    const server = http.createServer((req, res) => {
      serverHits += 1;
      if (req.url !== '/api/v1/public/site/pages/pricing') {
        res.writeHead(404).end();
        return;
      }
      if (mode === 'ok') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ slug: 'pricing', title: 'پلن‌های تسک‌دون' }));
        return;
      }
      if (mode === 'rate_limit') {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '1' });
        res.end(JSON.stringify({ statusCode: 429, message: 'Too Many Requests' }));
        return;
      }
      // mode === 'timeout': intentionally hang longer than client timeoutMs
    });
    servers.push(server);

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP port');

    let clock = 1_000;
    const client = createPublicSiteClient({
      apiOrigin: `http://127.0.0.1:${address.port}`,
      freshTtlMs: 500,
      staleTtlMs: 60_000,
      cooldownOnRateLimitMs: 1_000,
      timeoutMs: 120,
      now: () => clock,
    });

    // 1) 20 concurrent cold requests coalesce into 1 HTTP hit.
    const burst1 = await Promise.all(
      Array.from({ length: 20 }, () =>
        client.publicSiteFetch<{ slug: string; title: string }>('/pages/pricing'),
      ),
    );
    expect(serverHits).toBe(1);
    expect(burst1.every((item) => item?.title === 'پلن‌های تسک‌دون')).toBe(true);

    // 2) Fresh TTL expires, server returns 429 -> 20 concurrent requests still get 200 data, only 1 upstream hit.
    clock += 1_000;
    mode = 'rate_limit';
    const burst2 = await Promise.all(
      Array.from({ length: 20 }, () =>
        client.publicSiteFetch<{ slug: string; title: string }>('/pages/pricing'),
      ),
    );
    expect(serverHits).toBe(2);
    expect(burst2.every((item) => item?.title === 'پلن‌های تسک‌دون')).toBe(true);

    // 3) Cooldown expires, server hangs (timeout) -> client aborts at 120ms and still serves stale 200 data.
    clock += 2_000;
    mode = 'timeout';
    const burst3 = await Promise.all(
      Array.from({ length: 10 }, () =>
        client.publicSiteFetch<{ slug: string; title: string }>('/pages/pricing'),
      ),
    );
    expect(serverHits).toBe(3);
    expect(burst3.every((item) => item?.title === 'پلن‌های تسک‌دون')).toBe(true);
  });

  it('applies short cooldown on cold timeout and 5xx before retrying upstream', async () => {
    let clock = 5_000;
    const timeoutErr = new DOMException('The operation timed out', 'TimeoutError');
    const fetcher = vi
      .fn()
      .mockRejectedValueOnce(timeoutErr)
      .mockResolvedValueOnce(new Response('bad gateway', { status: 502 }))
      .mockResolvedValueOnce(jsonResponse({ slug: 'pricing', recovered: true })) as unknown as typeof fetch;

    const client = createPublicSiteClient({
      apiOrigin: 'http://api.local',
      cooldownOnErrorMs: 5_000,
      fetcher,
      now: () => clock,
    });

    await expect(client.publicSiteFetch('/pages/pricing')).rejects.toMatchObject({
      status: 504,
      reason: 'timeout',
      retryAfterSeconds: 5,
    });
    expect(fetcher).toHaveBeenCalledTimes(1);

    // Within 5s error cooldown, second cold request must not hit upstream.
    clock += 2_000;
    await expect(client.publicSiteFetch('/pages/pricing')).rejects.toMatchObject({
      status: 504,
      reason: 'timeout',
      retryAfterSeconds: 3,
    });
    expect(fetcher).toHaveBeenCalledTimes(1);

    // After cooldown expires, upstream is retried (returns 502 -> enters cooldown again).
    clock += 4_000;
    await expect(client.publicSiteFetch('/pages/pricing')).rejects.toMatchObject({
      status: 502,
      reason: 'http_error',
      retryAfterSeconds: 5,
    });
    expect(fetcher).toHaveBeenCalledTimes(2);

    // After 502 cooldown expires, upstream recovers.
    clock += 6_000;
    expect(await client.publicSiteFetch('/pages/pricing')).toEqual({ slug: 'pricing', recovered: true });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
});
