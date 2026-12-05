export type PublicSiteUnavailableReason = 'rate_limited' | 'timeout' | 'http_error' | 'network_error';

export class PublicSiteUnavailableError extends Error {
  readonly status: number;
  readonly reason: PublicSiteUnavailableReason;
  readonly retryAfterSeconds: number;

  constructor(status: number, reason: PublicSiteUnavailableReason, retryAfterSeconds = 15, message?: string) {
    super(message ?? `Public site content unavailable (${reason}, HTTP ${status})`);
    this.name = 'PublicSiteUnavailableError';
    this.status = status;
    this.reason = reason;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface PublicSiteClientOptions {
  apiOrigin?: string;
  freshTtlMs?: number;
  notFoundTtlMs?: number;
  staleTtlMs?: number;
  cooldownOnRateLimitMs?: number;
  timeoutMs?: number;
  maxEntries?: number;
  fetcher?: typeof fetch;
  now?: () => number;
}

export interface PublicSiteRequestOptions<T> {
  fallbackOnColdError?: T | null;
}

interface CacheEntry<T> {
  value: T | null;
  freshUntil: number;
  staleUntil: number;
}

const DEFAULT_FRESH_TTL_MS = 15_000;
const DEFAULT_NOT_FOUND_TTL_MS = 5_000;
const DEFAULT_STALE_TTL_MS = 600_000;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 15_000;
const MIN_RATE_LIMIT_COOLDOWN_MS = 1_000;
const MAX_RATE_LIMIT_COOLDOWN_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_ENTRIES = 500;

function parseRetryAfterMs(headerValue: string | null, nowMs: number, fallbackMs: number): number {
  if (!headerValue) return fallbackMs;
  const trimmed = headerValue.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(
      MAX_RATE_LIMIT_COOLDOWN_MS,
      Math.max(MIN_RATE_LIMIT_COOLDOWN_MS, Math.ceil(seconds * 1000)),
    );
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - nowMs;
    return Math.min(MAX_RATE_LIMIT_COOLDOWN_MS, Math.max(MIN_RATE_LIMIT_COOLDOWN_MS, delta));
  }
  return fallbackMs;
}

function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
}

export function createPublicSiteClient(options: PublicSiteClientOptions = {}) {
  const apiOrigin = (options.apiOrigin ?? process.env.TASKIN_API_ORIGIN ?? 'http://localhost:4000').replace(
    /\/+$/,
    '',
  );
  const freshTtlMs = options.freshTtlMs ?? DEFAULT_FRESH_TTL_MS;
  const notFoundTtlMs = options.notFoundTtlMs ?? DEFAULT_NOT_FOUND_TTL_MS;
  const staleTtlMs = options.staleTtlMs ?? DEFAULT_STALE_TTL_MS;
  const cooldownOnRateLimitMs = options.cooldownOnRateLimitMs ?? DEFAULT_RATE_LIMIT_COOLDOWN_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const fetcher: typeof fetch = options.fetcher ?? ((input, init) => globalThis.fetch(input, init));
  const now = options.now ?? (() => Date.now());

  const cache = new Map<string, CacheEntry<unknown>>();
  const inFlight = new Map<string, Promise<unknown>>();
  let rateLimitedUntil = 0;

  function setCacheEntry<T>(path: string, entry: CacheEntry<T>) {
    if (cache.has(path)) cache.delete(path);
    else if (cache.size >= maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(path, entry);
  }

  function resolveFromStale<T>(path: string, nowMs: number, error: PublicSiteUnavailableError): T | null {
    const existing = cache.get(path) as CacheEntry<T> | undefined;
    if (existing && nowMs < existing.staleUntil) {
      return existing.value;
    }
    throw error;
  }

  async function fetchFromUpstream<T>(path: string): Promise<T | null> {
    const startMs = now();
    if (startMs < rateLimitedUntil) {
      const remainingSeconds = Math.max(1, Math.ceil((rateLimitedUntil - startMs) / 1000));
      return resolveFromStale(
        path,
        startMs,
        new PublicSiteUnavailableError(
          429,
          'rate_limited',
          remainingSeconds,
          'Public site API is in rate-limit cooldown',
        ),
      );
    }

    let response: Response;
    try {
      response = await fetcher(`${apiOrigin}/api/v1/public/site${path}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Accept: 'application/json' },
      });
    } catch (error) {
      const errTime = now();
      const reason: PublicSiteUnavailableReason = isTimeoutError(error) ? 'timeout' : 'network_error';
      const status = reason === 'timeout' ? 504 : 503;
      return resolveFromStale(path, errTime, new PublicSiteUnavailableError(status, reason, 10));
    }

    const doneMs = now();
    if (response.status === 404) {
      setCacheEntry<T>(path, {
        value: null,
        freshUntil: doneMs + notFoundTtlMs,
        staleUntil: doneMs + notFoundTtlMs,
      });
      return null;
    }

    if (response.status === 429) {
      const retryMs = parseRetryAfterMs(response.headers.get('retry-after'), doneMs, cooldownOnRateLimitMs);
      rateLimitedUntil = Math.max(rateLimitedUntil, doneMs + retryMs);
      return resolveFromStale(
        path,
        doneMs,
        new PublicSiteUnavailableError(429, 'rate_limited', Math.max(1, Math.ceil(retryMs / 1000))),
      );
    }

    if (!response.ok) {
      return resolveFromStale(
        path,
        doneMs,
        new PublicSiteUnavailableError(response.status, 'http_error', 10),
      );
    }

    // Nest/Express may serialize a missing nullable lookup as an empty 200 response.
    const body = await response.text();
    const parsed = body.trim() ? (JSON.parse(body) as T) : null;
    setCacheEntry<T>(path, {
      value: parsed,
      freshUntil: doneMs + freshTtlMs,
      staleUntil: doneMs + staleTtlMs,
    });
    return parsed;
  }

  async function publicSiteFetch<T>(
    path: string,
    reqOptions?: PublicSiteRequestOptions<T>,
  ): Promise<T | null> {
    const nowMs = now();
    const cached = cache.get(path) as CacheEntry<T> | undefined;
    if (cached && nowMs < cached.freshUntil) {
      return cached.value;
    }

    let flight = inFlight.get(path) as Promise<T | null> | undefined;
    if (!flight) {
      flight = fetchFromUpstream<T>(path).finally(() => {
        inFlight.delete(path);
      });
      inFlight.set(path, flight);
    }

    try {
      return await flight;
    } catch (error) {
      if (reqOptions && 'fallbackOnColdError' in reqOptions && error instanceof PublicSiteUnavailableError) {
        return reqOptions.fallbackOnColdError ?? null;
      }
      throw error;
    }
  }

  function clearCache() {
    cache.clear();
    inFlight.clear();
    rateLimitedUntil = 0;
  }

  return {
    publicSiteFetch,
    clearCache,
    getCacheSize: () => cache.size,
    getInFlightCount: () => inFlight.size,
  };
}
