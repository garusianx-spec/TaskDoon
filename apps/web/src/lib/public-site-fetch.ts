import { createHash, randomBytes } from 'node:crypto';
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
  cooldownOnErrorMs?: number;
  timeoutMs?: number;
  maxEntries?: number;
  cacheDir?: string | null;
  versionCheck?: boolean;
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
  version?: string;
}

const DEFAULT_FRESH_TTL_MS = 15_000;
const DEFAULT_NOT_FOUND_TTL_MS = 5_000;
const DEFAULT_STALE_TTL_MS = 600_000;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 15_000;
const DEFAULT_ERROR_COOLDOWN_MS = 10_000;
const MIN_RATE_LIMIT_COOLDOWN_MS = 1_000;
const MAX_RATE_LIMIT_COOLDOWN_MS = 60_000;
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_ENTRIES = 500;
const LOCK_POLL_INTERVAL_MS = 15;
const REAP_STALE_MS = 2_000;

function resolveDefaultCacheDir(): string {
  const configured = process.env.PUBLIC_SITE_CACHE_DIR?.trim();
  if (configured) return configured;
  const uid = typeof process.getuid === 'function' ? String(process.getuid()) : 'user';
  return pathModule.join(os.tmpdir(), `taskin-public-site-cache-${uid}`);
}

interface CooldownRecord {
  until: number;
  status: number;
  reason: PublicSiteUnavailableReason;
}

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
  const cooldownOnErrorMs = options.cooldownOnErrorMs ?? DEFAULT_ERROR_COOLDOWN_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const fetcher: typeof fetch = options.fetcher ?? ((input, init) => globalThis.fetch(input, init));
  const now = options.now ?? (() => Date.now());
  const versionCheck = options.versionCheck ?? (!options.fetcher && !options.now);
  const configuredCacheDir =
    options.cacheDir === undefined
      ? options.fetcher || options.now
        ? null
        : resolveDefaultCacheDir()
      : options.cacheDir;
  const originHash = createHash('sha256').update(apiOrigin).digest('hex').slice(0, 12);
  let tempCounter = 0;

  const cache = new Map<string, CacheEntry<unknown>>();
  const inFlight = new Map<string, Promise<unknown>>();
  let inFlightVersion: Promise<string | null> | null = null;
  let lastKnownVersion: string | null = null;
  let cooldownState: CooldownRecord = { until: 0, status: 429, reason: 'rate_limited' };

  function isEntryFresh<T>(
    entry: CacheEntry<T> | undefined,
    nowMs: number,
    activeVersion: string | null,
  ): boolean {
    if (!entry || nowMs >= entry.freshUntil) return false;
    if (versionCheck) {
      return activeVersion !== null && entry.version === activeVersion;
    }
    return true;
  }

  async function fetchSiteVersion(): Promise<string | null> {
    if (!versionCheck) return null;
    if (!inFlightVersion) {
      inFlightVersion = (async () => {
        try {
          const res = await fetcher(`${apiOrigin}/api/v1/public/site/version`, {
            cache: 'no-store',
            signal: AbortSignal.timeout(Math.min(timeoutMs, 2_000)),
            headers: { Accept: 'application/json' },
          });
          if (!res.ok) return null;
          const payload = (await res.json()) as { version?: unknown };
          const ver = typeof payload.version === 'string' ? payload.version : null;
          if (ver !== null && lastKnownVersion !== null && ver !== lastKnownVersion) {
            cache.clear();
          }
          if (ver !== null) lastKnownVersion = ver;
          return ver;
        } catch {
          return null;
        }
      })().finally(() => {
        inFlightVersion = null;
      });
    }
    return inFlightVersion;
  }

  function ensureSafeDiskCacheDir(): string | null {
    if (!configuredCacheDir) return null;
    try {
      fs.mkdirSync(configuredCacheDir, { recursive: true, mode: 0o700 });
      const stat = fs.lstatSync(configuredCacheDir);
      if (stat.isSymbolicLink() || !stat.isDirectory()) return null;
      if (typeof process.getuid === 'function' && stat.uid !== process.getuid()) {
        return null;
      }
      if ((stat.mode & 0o077) !== 0) {
        fs.chmodSync(configuredCacheDir, 0o700);
        const recheck = fs.lstatSync(configuredCacheDir);
        if ((recheck.mode & 0o077) !== 0) return null;
      }
      return configuredCacheDir;
    } catch {
      return null;
    }
  }

  function keyHashForPath(path: string): string {
    return createHash('sha256').update(`${apiOrigin}:${path}`).digest('hex');
  }

  function diskEntryPath(path: string): string | null {
    const dir = ensureSafeDiskCacheDir();
    if (!dir) return null;
    return pathModule.join(dir, `${keyHashForPath(path)}.json`);
  }

  function diskLockPath(path: string): string | null {
    const dir = ensureSafeDiskCacheDir();
    if (!dir) return null;
    return pathModule.join(dir, `${keyHashForPath(path)}.lock`);
  }

  function diskCooldownPath(): string | null {
    const dir = ensureSafeDiskCacheDir();
    if (!dir) return null;
    return pathModule.join(dir, `_cooldown_${originHash}.json`);
  }

  function readSafeJsonFile(filePath: string): string | null {
    try {
      const stat = fs.lstatSync(filePath);
      if (stat.isSymbolicLink() || !stat.isFile()) return null;
      if (typeof process.getuid === 'function' && stat.uid !== process.getuid()) return null;
      const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0);
      const fd = fs.openSync(filePath, flags);
      try {
        return fs.readFileSync(fd, 'utf8');
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      return null;
    }
  }

  function writeJsonAtomic(filePath: string | null, data: unknown) {
    if (!filePath) return;
    try {
      const tmpPath = `${filePath}.${process.pid}.${++tempCounter}.tmp`;
      const flags =
        fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW ?? 0);
      const fd = fs.openSync(tmpPath, flags, 0o600);
      try {
        fs.writeFileSync(fd, JSON.stringify(data), 'utf8');
      } finally {
        fs.closeSync(fd);
      }
      if (!ensureSafeDiskCacheDir()) {
        fs.rmSync(tmpPath, { force: true });
        return;
      }
      fs.renameSync(tmpPath, filePath);
    } catch {
      /* Disk backing is best-effort; in-memory cache still serves this context. */
    }
  }

  function readDiskEntry<T>(path: string, nowMs: number): CacheEntry<T> | undefined {
    const filePath = diskEntryPath(path);
    if (!filePath) return undefined;
    try {
      const raw = readSafeJsonFile(filePath);
      if (!raw) return undefined;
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

  function readEffectiveCooldown(nowMs: number): CooldownRecord {
    const filePath = diskCooldownPath();
    if (!filePath) return cooldownState;
    try {
      const raw = readSafeJsonFile(filePath);
      if (!raw) return cooldownState;
      const parsed = JSON.parse(raw) as Partial<CooldownRecord>;
      if (
        typeof parsed.until === 'number' &&
        parsed.until > nowMs &&
        parsed.until > cooldownState.until &&
        typeof parsed.status === 'number' &&
        typeof parsed.reason === 'string'
      ) {
        cooldownState = {
          until: parsed.until,
          status: parsed.status,
          reason: parsed.reason as PublicSiteUnavailableReason,
        };
      }
    } catch {
      /* No active disk cooldown record. */
    }
    return cooldownState;
  }

  function recordCooldown(until: number, status: number, reason: PublicSiteUnavailableReason) {
    if (until > cooldownState.until) {
      cooldownState = { until, status, reason };
      writeJsonAtomic(diskCooldownPath(), cooldownState);
    }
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

  function resolveFromStale<T>(
    path: string,
    nowMs: number,
    error: PublicSiteUnavailableError,
    activeVersion: string | null,
  ): T | null {
    if (versionCheck && activeVersion === null) {
      throw error;
    }
    const existing = (cache.get(path) as CacheEntry<T> | undefined) ?? readDiskEntry<T>(path, nowMs);
    if (existing && nowMs < existing.staleUntil && (!versionCheck || existing.version === activeVersion)) {
      cache.set(path, existing);
      return existing.value;
    }
    throw error;
  }

  function createUniqueToken(): string {
    return `${process.pid}-${++tempCounter}-${randomBytes(8).toString('hex')}`;
  }

  function releaseOwnedFile(filePath: string, expectedToken: string) {
    try {
      const current = readSafeJsonFile(filePath);
      if (current === expectedToken) {
        fs.rmSync(filePath, { force: true });
      }
    } catch {
      /* Ignore release errors if file was already removed. */
    }
  }

  function writeExclusiveToken(filePath: string, token: string): boolean {
    const flags =
      fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW ?? 0);
    const fd = fs.openSync(filePath, flags, 0o600);
    try {
      fs.writeFileSync(fd, token, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
    return true;
  }

  function tryAcquireLock(lockPath: string): string | null {
    const lockToken = createUniqueToken();
    try {
      writeExclusiveToken(lockPath, lockToken);
      return lockToken;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        const reapPath = `${lockPath}.reap`;
        try {
          const stat = fs.lstatSync(lockPath);
          if (Date.now() - stat.mtimeMs <= timeoutMs + 2_000) {
            return null;
          }
          // Serialize stale-lock eviction across concurrent waiters via an atomic reaper lock.
          const reapToken = createUniqueToken();
          try {
            writeExclusiveToken(reapPath, reapToken);
          } catch (reapErr) {
            if ((reapErr as NodeJS.ErrnoException).code === 'EEXIST') {
              try {
                const reapStat = fs.lstatSync(reapPath);
                if (Date.now() - reapStat.mtimeMs > REAP_STALE_MS) {
                  fs.rmSync(reapPath, { force: true });
                }
              } catch {
                /* Ignore if another waiter already cleaned up the crashed reaper lock. */
              }
            }
            return null;
          }
          try {
            const recheck = fs.lstatSync(lockPath);
            if (Date.now() - recheck.mtimeMs <= timeoutMs + 2_000) {
              return null;
            }
            fs.rmSync(lockPath, { force: true });
            writeExclusiveToken(lockPath, lockToken);
            return lockToken;
          } finally {
            releaseOwnedFile(reapPath, reapToken);
          }
        } catch {
          /* Another waiter holds the reaper lock or lock state changed; keep polling. */
        }
      }
      return null;
    }
  }

  async function fetchFromUpstream<T>(
    path: string,
    expectedVersion: string | null = null,
    allowVersionRetry = true,
  ): Promise<T | null> {
    const startMs = now();
    const startVersion = expectedVersion ?? (versionCheck ? await fetchSiteVersion() : null);
    const activeCooldown = readEffectiveCooldown(startMs);
    if (startMs < activeCooldown.until) {
      const remainingSeconds = Math.max(1, Math.ceil((activeCooldown.until - startMs) / 1000));
      return resolveFromStale(
        path,
        startMs,
        new PublicSiteUnavailableError(
          activeCooldown.status,
          activeCooldown.reason,
          remainingSeconds,
          `Public site API is in ${activeCooldown.reason} cooldown`,
        ),
        startVersion,
      );
    }

    const lockPath = diskLockPath(path);
    let ownedLockToken: string | null = null;
    if (lockPath) {
      ownedLockToken = tryAcquireLock(lockPath);
      if (!ownedLockToken) {
        const deadline = Date.now() + timeoutMs + 100;
        while (Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, LOCK_POLL_INTERVAL_MS));
          const pollNow = now();
          const freshFromDisk = readDiskEntry<T>(path, pollNow);
          if (freshFromDisk && isEntryFresh(freshFromDisk, pollNow, startVersion)) {
            cache.set(path, freshFromDisk);
            return freshFromDisk.value;
          }
          const pollCooldown = readEffectiveCooldown(pollNow);
          if (pollNow < pollCooldown.until) {
            const remainingSeconds = Math.max(1, Math.ceil((pollCooldown.until - pollNow) / 1000));
            return resolveFromStale(
              path,
              pollNow,
              new PublicSiteUnavailableError(
                pollCooldown.status,
                pollCooldown.reason,
                remainingSeconds,
                `Public site API is in ${pollCooldown.reason} cooldown`,
              ),
              startVersion,
            );
          }
          const reacquiredToken = tryAcquireLock(lockPath);
          if (reacquiredToken) {
            ownedLockToken = reacquiredToken;
            break;
          }
        }
        if (!ownedLockToken) {
          const waitEndMs = now();
          const retrySeconds = Math.max(1, Math.ceil(cooldownOnErrorMs / 1000));
          return resolveFromStale(
            path,
            waitEndMs,
            new PublicSiteUnavailableError(
              504,
              'timeout',
              retrySeconds,
              'Timed out waiting for in-flight public site fetch lock',
            ),
            startVersion,
          );
        }
      }
    }

    try {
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
        const retrySeconds = Math.max(1, Math.ceil(cooldownOnErrorMs / 1000));
        if (cooldownOnErrorMs > 0) {
          recordCooldown(errTime + cooldownOnErrorMs, status, reason);
        }
        return resolveFromStale(
          path,
          errTime,
          new PublicSiteUnavailableError(status, reason, retrySeconds),
          startVersion,
        );
      }

      const doneMs = now();
      if (response.status === 404) {
        if (versionCheck && startVersion !== null) {
          const endVersion = await fetchSiteVersion();
          if (endVersion !== null && endVersion !== startVersion) {
            if (allowVersionRetry) {
              return fetchFromUpstream<T>(path, endVersion, false);
            }
            return null;
          }
        }
        if (!versionCheck || startVersion !== null) {
          setCacheEntry<T>(path, {
            value: null,
            freshUntil: doneMs + notFoundTtlMs,
            staleUntil: doneMs + notFoundTtlMs,
            ...(startVersion !== null ? { version: startVersion } : {}),
          });
        }
        return null;
      }

      if (response.status === 429) {
        const retryMs = parseRetryAfterMs(response.headers.get('retry-after'), doneMs, cooldownOnRateLimitMs);
        recordCooldown(doneMs + retryMs, 429, 'rate_limited');
        return resolveFromStale(
          path,
          doneMs,
          new PublicSiteUnavailableError(429, 'rate_limited', Math.max(1, Math.ceil(retryMs / 1000))),
          startVersion,
        );
      }

      if (!response.ok) {
        const retrySeconds = Math.max(1, Math.ceil(cooldownOnErrorMs / 1000));
        if (cooldownOnErrorMs > 0) {
          recordCooldown(doneMs + cooldownOnErrorMs, response.status, 'http_error');
        }
        return resolveFromStale(
          path,
          doneMs,
          new PublicSiteUnavailableError(response.status, 'http_error', retrySeconds),
          startVersion,
        );
      }

      // Nest/Express may serialize a missing nullable lookup as an empty 200 response.
      const body = await response.text();
      const parsed = body.trim() ? (JSON.parse(body) as T) : null;
      if (versionCheck && startVersion !== null) {
        const endVersion = await fetchSiteVersion();
        if (endVersion !== null && endVersion !== startVersion) {
          if (allowVersionRetry) {
            return fetchFromUpstream<T>(path, endVersion, false);
          }
          return parsed;
        }
      }
      if (!versionCheck || startVersion !== null) {
        setCacheEntry<T>(path, {
          value: parsed,
          freshUntil: doneMs + freshTtlMs,
          staleUntil: doneMs + staleTtlMs,
          ...(startVersion !== null ? { version: startVersion } : {}),
        });
      }
      return parsed;
    } finally {
      if (ownedLockToken && lockPath) {
        releaseOwnedFile(lockPath, ownedLockToken);
      }
    }
  }

  async function publicSiteFetch<T>(
    path: string,
    reqOptions?: PublicSiteRequestOptions<T>,
  ): Promise<T | null> {
    const nowMs = now();
    const cached = cache.get(path) as CacheEntry<T> | undefined;
    const diskCached = !cached ? readDiskEntry<T>(path, nowMs) : undefined;
    const activeVersion = versionCheck ? await fetchSiteVersion() : null;

    if (cached && isEntryFresh(cached, nowMs, activeVersion)) {
      return cached.value;
    }
    if (cached && activeVersion !== null && cached.version !== activeVersion) {
      cache.delete(path);
    }

    if (diskCached && isEntryFresh(diskCached, nowMs, activeVersion)) {
      cache.set(path, diskCached);
      return diskCached.value;
    }

    let flight = inFlight.get(path) as Promise<T | null> | undefined;
    if (!flight) {
      flight = fetchFromUpstream<T>(path, activeVersion).finally(() => {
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
    lastKnownVersion = null;
    cooldownState = { until: 0, status: 429, reason: 'rate_limited' };
    const safeDir = ensureSafeDiskCacheDir();
    if (safeDir) {
      try {
        for (const entry of fs.readdirSync(/*turbopackIgnore: true*/ safeDir)) {
          if (entry.endsWith('.json') || entry.endsWith('.lock')) {
            fs.rmSync(pathModule.join(/*turbopackIgnore: true*/ safeDir, entry), { force: true });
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
