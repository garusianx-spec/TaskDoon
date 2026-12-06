import { NextRequest, NextResponse } from 'next/server';

const UNAVAILABLE_HTML = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>محتوای این صفحه موقتاً در دسترس نیست | تسک‌دون</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #090d16; color: #f8fafc; display: grid; min-height: 100vh; place-items: center; padding: 24px; }
    main { max-width: 460px; text-align: center; background: #0d121f; border: 1px solid rgba(255,255,255,0.1); border-radius: 16px; padding: 32px 24px; }
    h1 { font-size: 1.25rem; margin: 0 0 12px; }
    p { font-size: 0.95rem; color: #94a3b8; line-height: 1.7; margin: 0 0 24px; }
    .actions { display: flex; gap: 12px; justify-content: center; flex-wrap: wrap; }
    a, button { font: inherit; padding: 10px 18px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.14); text-decoration: none; cursor: pointer; }
    button { background: #2563eb; color: #fff; border-color: #2563eb; }
    a { background: transparent; color: #e2e8f0; }
  </style>
</head>
<body>
  <main role="alert">
    <h1>محتوای این صفحه موقتاً در دسترس نیست</h1>
    <p>ارتباط با سرویس محتوا با تأخیر یا محدودیت موقت مواجه شد. چند لحظه دیگر دوباره تلاش کنید.</p>
    <div class="actions">
      <button type="button" onclick="window.location.reload()">تلاش دوباره</button>
      <a href="/">صفحه اصلی</a>
    </div>
  </main>
</body>
</html>`;

export function parseRetryAfterParam(raw: string | null): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return 15;
  return Math.min(60, Math.ceil(n));
}

export async function GET(request: NextRequest) {
  const retryAfter = parseRetryAfterParam(request.nextUrl.searchParams.get('retryAfter'));
  return new NextResponse(UNAVAILABLE_HTML, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Retry-After': String(retryAfter),
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
