import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import pathModule from 'node:path';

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
  cacheDir?: string | null;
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
const DEFAULT_CACHE_DIR = pathModule.join(os.tmpdir(), 'taskin-public-site-cache');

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
  const diskCacheDir =
    options.cacheDir === undefined
      ? options.fetcher || options.now
        ? null
        : DEFAULT_CACHE_DIR
      : options.cacheDir;
  const originHash = createHash('sha256').update(apiOrigin).digest('hex').slice(0, 12);
  let tempCounter = 0;

  const cache = new Map<string, CacheEntry<unknown>>();
  const inFlight = new Map<string, Promise<unknown>>();
  let rateLimitedUntil = 0;

  function diskEntryPath(path: string): string | null {
    if (!diskCacheDir) return null;
    const keyHash = createHash('sha256').update(`${apiOrigin}:${path}`).digest('hex');
    return pathModule.join(diskCacheDir, `${keyHash}.json`);
  }

  function diskRateLimitPath(): string | null {
    if (!diskCacheDir) return null;
    return pathModule.join(diskCacheDir, `_rate_limit_${originHash}.json`);
  }

  function writeJsonAtomic(filePath: string | null, data: unknown) {
    if (!filePath || !diskCacheDir) return;
    try {
      fs.mkdirSync(diskCacheDir, { recursive: true });
      const tmpPath = `${filePath}.${process.pid}.${++tempCounter}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf8');
      fs.renameSync(tmpPath, filePath);
    } catch {
      /* Disk backing is best-effort; in-memory cache still serves this context. */
    }
  }

  function readDiskEntry<T>(path: string, nowMs: number): CacheEntry<T> | undefined {
    const filePath = diskEntryPath(path);
    if (!filePath) return undefined;
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as CacheEntry<T>;
      if (
        parsed &&
        typeof parsed.freshUntil === 'number' &&
        typeof parsed.staleUntil === 'number' &&
        nowMs < parsed.staleUntil
      ) {
        return parsed;
      }
    } catch {
      /* Missing or unreadable disk cache entry. */
    }
    return undefined;
  }

  function readEffectiveRateLimitUntil(nowMs: number): number {
    const filePath = diskRateLimitPath();
    if (!filePath) return rateLimitedUntil;
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as { until?: unknown };
      if (typeof parsed.until === 'number' && parsed.until > nowMs) {
        rateLimitedUntil = Math.max(rateLimitedUntil, parsed.until);
      }
    } catch {
      /* No active disk rate-limit record. */
    }
    return rateLimitedUntil;
  }

  function setCacheEntry<T>(path: string, entry: CacheEntry<T>) {
    if (cache.has(path)) cache.delete(path);
    else if (cache.size >= maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(path, entry);
    writeJsonAtomic(diskEntryPath(path), entry);
  }

  function resolveFromStale<T>(path: string, nowMs: number, error: PublicSiteUnavailableError): T | null {
    const existing = (cache.get(path) as CacheEntry<T> | undefined) ?? readDiskEntry<T>(path, nowMs);
    if (existing && nowMs < existing.staleUntil) {
      cache.set(path, existing);
      return existing.value;
    }
    throw error;
  }

  async function fetchFromUpstream<T>(path: string): Promise<T | null> {
    const startMs = now();
    const activeRateLimitUntil = readEffectiveRateLimitUntil(startMs);
    if (startMs < activeRateLimitUntil) {
      const remainingSeconds = Math.max(1, Math.ceil((activeRateLimitUntil - startMs) / 1000));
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
      writeJsonAtomic(diskRateLimitPath(), { until: rateLimitedUntil });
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

    const diskCached = readDiskEntry<T>(path, nowMs);
    if (diskCached && nowMs < diskCached.freshUntil) {
      cache.set(path, diskCached);
      return diskCached.value;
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
    if (diskCacheDir) {
      try {
        for (const entry of fs.readdirSync(diskCacheDir)) {
          if (entry.endsWith('.json')) {
            fs.rmSync(pathModule.join(diskCacheDir, entry), { force: true });
          }
        }
      } catch {
        /* Ignore cleanup errors if cacheDir does not exist yet. */
      }
    }
  }

  return {
    publicSiteFetch,
    clearCache,
    getCacheSize: () => cache.size,
    getInFlightCount: () => inFlight.size,
  };
}
