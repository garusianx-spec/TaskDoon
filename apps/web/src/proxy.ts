import { NextRequest, NextResponse } from 'next/server';
import { checkPublicSiteAvailability } from '@/lib/public-site-availability';

export async function proxy(request: NextRequest) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return NextResponse.next();
  }

  const availability = await checkPublicSiteAvailability(request.nextUrl.pathname);
  if (availability.available) {
    return NextResponse.next();
  }

  const target = new URL('/api/public-unavailable', request.url);
  target.searchParams.set('retryAfter', String(availability.retryAfterSeconds));
  return NextResponse.rewrite(target);
}

export const config = {
  matcher: [
    '/((?!api|_next|admin|feed|tasks|projects|chats|notes|calendar|directory|settings|more|invite|signed-out|reset-password|health|favicon\\.ico|icon\\.svg|apple-icon\\.png|robots\\.txt|sitemap\\.xml).*)',
  ],
};
