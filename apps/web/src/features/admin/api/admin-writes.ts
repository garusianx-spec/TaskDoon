import { http } from '@/lib/api-client';

function writeOptions() {
  if (typeof document === 'undefined') return {};
  for (const name of ['__Host-taskin_csrf', 'taskin_csrf']) {
    const found = document.cookie
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name}=`));
    if (found) return { headers: { 'x-csrf-token': decodeURIComponent(found.slice(name.length + 1)) } };
  }
  return {};
}
export const adminWrites = {
  post: <T>(path: string, body?: unknown, idempotencyKey?: string) =>
    http.post<T>(path, body, { ...writeOptions(), ...(idempotencyKey ? { idempotencyKey } : {}) }),
  put: <T>(path: string, body?: unknown) => http.put<T>(path, body, writeOptions()),
  patch: <T>(path: string, body?: unknown) => http.patch<T>(path, body, writeOptions()),
  delete: <T>(path: string) => http.delete<T>(path, undefined, writeOptions()),
};
