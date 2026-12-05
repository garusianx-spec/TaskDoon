import {
  createPublicSiteClient,
  PublicSiteUnavailableError,
  type PublicSiteUnavailableReason,
} from '@/lib/public-site-fetch';

const PRIVATE_PREFIX_RE =
  /^\/(admin|api|feed|tasks|projects|chats|notes|calendar|directory|settings|more|invite|signed-out|reset-password|_next|health|marketing|fonts)(\/|$)/;

const ASSET_EXTENSION_RE = /\.[a-z0-9]{1,12}$/i;

const globalForPublicSite = globalThis as typeof globalThis & {
  __taskinPublicSiteClient?: ReturnType<typeof createPublicSiteClient>;
};

function getSharedClient() {
  if (!globalForPublicSite.__taskinPublicSiteClient) {
    globalForPublicSite.__taskinPublicSiteClient = createPublicSiteClient();
  }
  return globalForPublicSite.__taskinPublicSiteClient;
}

export function resolvePublicSiteApiPath(pathname: string): string | null {
  if (!pathname || PRIVATE_PREFIX_RE.test(pathname)) return null;
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (ASSET_EXTENSION_RE.test(clean)) return null;
  if (clean === '/') return '/pages/home';
  if (clean === '/blog') return '/pages/blog';
  if (clean === '/help') return '/pages/help';

  const parts = clean.slice(1).split('/').filter(Boolean);
  if (parts.length === 2 && parts[0] && parts[1]) {
    const prefix = parts[0];
    const slug = parts[1];
    const kind = {
      features: 'feature',
      blog: 'article',
      help: 'help',
      careers: 'job',
    }[prefix];
    if (kind) return `/documents/${kind}/${encodeURIComponent(slug)}`;
  }

  return `/pages/${encodeURIComponent(parts.join('/'))}`;
}

export type PublicSiteAvailability =
  { available: true } | { available: false; retryAfterSeconds: number; reason: PublicSiteUnavailableReason };

export async function checkPublicSiteAvailability(
  pathname: string,
  client = getSharedClient(),
): Promise<PublicSiteAvailability> {
  const apiPath = resolvePublicSiteApiPath(pathname);
  if (!apiPath) return { available: true };
  try {
    await client.publicSiteFetch(apiPath);
    return { available: true };
  } catch (error) {
    if (error instanceof PublicSiteUnavailableError) {
      return {
        available: false,
        retryAfterSeconds: error.retryAfterSeconds,
        reason: error.reason,
      };
    }
    return { available: false, retryAfterSeconds: 10, reason: 'http_error' };
  }
}
