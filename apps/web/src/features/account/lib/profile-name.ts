/** The same trimmed 2–80 character boundary as PATCH /me. */
export function profileNameError(value: string): string | undefined {
  const length = [...value.trim()].length;
  if (length < 2) return 'نام و نام خانوادگی را با دست‌کم ۲ نویسه وارد کنید.';
  if (length > 80) return 'نام و نام خانوادگی باید حداکثر ۸۰ نویسه باشد.';
  return undefined;
}

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function profileEmailError(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!SIMPLE_EMAIL_RE.test(trimmed)) return 'ایمیل سازمانی معتبر وارد کنید.';
  return undefined;
}
