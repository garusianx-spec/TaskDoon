export const SHORT_LINK_CODE_PATTERN = /^[a-z0-9][a-z0-9-]{2,31}$/;
export const SHORT_LINK_URL_LIMIT = 2048;

export function normalizeShortLinkUrl(input: string): string | null {
  const value = input.trim();
  if (
    value.length > SHORT_LINK_URL_LIMIT ||
    !/^https?:\/\//i.test(value) ||
    /\s/u.test(value) ||
    value.includes('\\')
  )
    return null;

  try {
    const url = new URL(value);
    return url.hostname && !url.username && !url.password && url.href.length <= SHORT_LINK_URL_LIMIT
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export interface ShortLinkView {
  readonly id: string;
  readonly code: string;
  readonly targetUrl: string;
  readonly title: string | null;
  readonly description: string | null;
  readonly clicks: number;
  readonly isActive: boolean;
  readonly createdBy: string | null;
  readonly createdAt: string;
}

export interface ShortLinkCreateBody {
  readonly code?: string;
  readonly targetUrl: string;
  readonly title?: string | null;
  readonly description?: string | null;
}

export type ShortLinkUpdateBody = Partial<Omit<ShortLinkCreateBody, 'code'>> & {
  readonly isActive?: boolean;
};

export interface ShortLinkPage {
  readonly items: readonly ShortLinkView[];
  readonly hasMore: boolean;
}
