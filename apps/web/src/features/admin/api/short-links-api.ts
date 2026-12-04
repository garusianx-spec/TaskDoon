import type {
  ShortLinkCreateBody,
  ShortLinkPage,
  ShortLinkUpdateBody,
  ShortLinkView,
} from '@taskin/contracts';
import { http, query } from '@/lib/api-client';
import { adminWrites } from './admin-writes';

const base = '/admin/short-links';
export type ShortLinkStatusFilter = '' | 'active' | 'inactive';

export const shortLinksApi = {
  list: (filters: { q: string; status: ShortLinkStatusFilter; page: number }) =>
    http.get<ShortLinkPage>(`${base}${query(filters)}`),
  create: (body: ShortLinkCreateBody) => adminWrites.post<ShortLinkView>(base, body),
  update: (id: string, body: ShortLinkUpdateBody) => adminWrites.patch<ShortLinkView>(`${base}/${id}`, body),
  delete: (id: string) => adminWrites.delete<void>(`${base}/${id}`),
};
