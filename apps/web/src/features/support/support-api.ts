import type {
  SupportAttachmentBody,
  SupportTicket,
  SupportTicketBody,
  SupportTicketPage,
} from '@taskin/contracts';
import { adminWrites } from '@/features/admin/api/admin-writes';
import { http } from '@/lib/api-client';

const userPath = '/support/tickets';
const staffPath = `/admin${userPath}`;
const path = (staff: boolean, id: string) => `${staff ? staffPath : userPath}/${encodeURIComponent(id)}`;

export const supportApi = {
  list: (staff: boolean, page: number, signal?: AbortSignal) =>
    http.get<SupportTicketPage>(`${staff ? staffPath : userPath}?page=${page}`, signal ? { signal } : {}),
  get: (staff: boolean, id: string) => http.get<SupportTicket>(path(staff, id)),
  create: (body: SupportTicketBody, idempotencyKey: string) =>
    http.post<SupportTicket>(userPath, body, { idempotencyKey }),
  attachment: (staff: boolean, id: string) =>
    http.get<SupportAttachmentBody>(`${path(staff, id)}/attachment`),
  reply: (staff: boolean, id: string, message: string, idempotencyKey: string) =>
    staff
      ? adminWrites.post<SupportTicket>(`${path(staff, id)}/replies`, { message }, idempotencyKey)
      : http.post<SupportTicket>(`${path(staff, id)}/replies`, { message }, { idempotencyKey }),
  status: (staff: boolean, id: string, status: 'reviewing' | 'closed') =>
    staff
      ? adminWrites.patch<SupportTicket>(`${path(staff, id)}/status`, { status })
      : http.post<SupportTicket>(`${path(staff, id)}/close`),
};
