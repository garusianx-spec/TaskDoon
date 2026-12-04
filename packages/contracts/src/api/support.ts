export const SUPPORT_CATEGORIES = ['technical', 'billing', 'suggestion', 'other'] as const;
export const SUPPORT_PRIORITIES = ['normal', 'high', 'urgent'] as const;
export const SUPPORT_STATUSES = ['open', 'reviewing', 'answered', 'closed'] as const;
export const SUPPORT_ATTACHMENT_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'] as const;
export const SUPPORT_ATTACHMENT_MAX_BYTES = 512 * 1024;

export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];
export type SupportAttachmentType = (typeof SUPPORT_ATTACHMENT_TYPES)[number];
export type SupportAuthor = 'requester' | 'support';

export interface SupportAttachment {
  readonly filename: string;
  readonly mediaType: SupportAttachmentType;
  readonly size: number;
}

export interface SupportAttachmentBody extends Omit<SupportAttachment, 'size'> {
  readonly data: string;
}

export interface SupportTicketBody {
  readonly subject: string;
  readonly category: SupportCategory;
  readonly priority: SupportPriority;
  readonly message: string;
  readonly attachment?: SupportAttachmentBody;
}

export interface SupportTicketSummary {
  readonly id: string;
  readonly number: number;
  readonly subject: string;
  readonly category: SupportCategory;
  readonly priority: SupportPriority;
  readonly status: SupportStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SupportMessage {
  readonly id: string;
  readonly author: SupportAuthor;
  readonly message: string;
  readonly createdAt: string;
}

export interface SupportTicket extends SupportTicketSummary {
  readonly attachment: SupportAttachment | null;
  readonly messages: readonly SupportMessage[];
}

export interface SupportTicketPage {
  readonly items: readonly SupportTicketSummary[];
  readonly hasMore: boolean;
}
