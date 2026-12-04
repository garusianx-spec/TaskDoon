import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq } from 'drizzle-orm';
import {
  SUPPORT_ATTACHMENT_MAX_BYTES,
  type SupportAttachmentBody,
  type SupportTicket,
  type SupportTicketBody,
  type SupportTicketPage,
  type SupportTicketSummary,
} from '@taskin/contracts';
import { AuditWriter } from '../../platform/audit/audit-writer.js';
import type { Tx } from '../../platform/db/database.js';
import { supportAttachments, supportMessages, supportTickets } from '../../platform/db/schema/all.js';
import { UnitOfWork } from '../../platform/db/unit-of-work.js';
import { ApiError } from '../../platform/http/api-error.js';
import { cleanFileName, sniff } from '../content/file-types.js';

export interface SupportActor {
  readonly userId: string;
  readonly staff: boolean;
}

type Ticket = typeof supportTickets.$inferSelect;
const attachmentMetadata = {
  filename: supportAttachments.filename,
  mediaType: supportAttachments.mediaType,
  size: supportAttachments.size,
};
const pageSize = 25;

function summary(ticket: Ticket): SupportTicketSummary {
  const { requesterId: _, createdAt, updatedAt, ...fields } = ticket;
  return { ...fields, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}

@Injectable()
export class SupportService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: AuditWriter,
  ) {}

  list(actor: SupportActor, page: number): Promise<SupportTicketPage> {
    return this.run(actor, async (tx) => {
      const rows = await tx
        .select()
        .from(supportTickets)
        .where(this.ownerScope(actor))
        .orderBy(desc(supportTickets.updatedAt), desc(supportTickets.id))
        .limit(pageSize + 1)
        .offset((page - 1) * pageSize);
      return { items: rows.slice(0, pageSize).map(summary), hasMore: rows.length > pageSize };
    });
  }

  get(actor: SupportActor, id: string): Promise<SupportTicket> {
    return this.run(actor, async (tx) => this.detail(tx, await this.ticket(tx, actor, id)));
  }

  create(actor: SupportActor, input: SupportTicketBody): Promise<SupportTicket> {
    const { subject, category, priority, message, attachment } = input;
    const file = attachment ? this.file(attachment) : null;
    return this.run(actor, async (tx) => {
      const [ticket] = await tx
        .insert(supportTickets)
        .values({ requesterId: actor.userId, subject, category, priority })
        .returning();
      if (!ticket) throw new Error('Support ticket insert returned no row');
      await tx
        .insert(supportMessages)
        .values({ ticketId: ticket.id, authorId: actor.userId, author: 'requester', message });
      if (file) await tx.insert(supportAttachments).values({ ticketId: ticket.id, ...file });
      await this.record(tx, 'support.ticket.create', ticket.id);
      return this.detail(tx, ticket);
    });
  }

  reply(actor: SupportActor, id: string, message: string): Promise<SupportTicket> {
    return this.run(actor, async (tx) => {
      const ticket = await this.ticket(tx, actor, id, true);
      if (ticket.status === 'closed') throw new ApiError('CONFLICT', 'The support ticket is closed.');
      await tx
        .insert(supportMessages)
        .values({
          ticketId: id,
          authorId: actor.userId,
          author: actor.staff ? 'support' : 'requester',
          message,
        });
      const updated = await this.update(tx, ticket, actor.staff ? 'answered' : 'open');
      await this.record(tx, 'support.ticket.reply', id, updated.status);
      return this.detail(tx, updated);
    });
  }

  setStatus(actor: SupportActor, id: string, status: 'reviewing' | 'closed'): Promise<SupportTicket> {
    return this.run(actor, async (tx) => {
      const ticket = await this.ticket(tx, actor, id, true);
      if (ticket.status === status) return this.detail(tx, ticket);
      if (ticket.status === 'closed') throw new ApiError('CONFLICT', 'The support ticket is closed.');
      const updated = await this.update(tx, ticket, status);
      await this.record(tx, 'support.ticket.status', id, status);
      return this.detail(tx, updated);
    });
  }

  getAttachment(actor: SupportActor, id: string): Promise<SupportAttachmentBody> {
    return this.run(actor, async (tx) => {
      await this.ticket(tx, actor, id);
      const [file] = await tx
        .select({ ...attachmentMetadata, data: supportAttachments.data })
        .from(supportAttachments)
        .where(eq(supportAttachments.ticketId, id));
      if (!file) throw ApiError.notFound('The attachment');
      return { filename: file.filename, mediaType: file.mediaType, data: file.data.toString('base64') };
    });
  }

  private file(file: SupportAttachmentBody) {
    const data = Buffer.from(file.data, 'base64');
    const filename = cleanFileName(file.filename);
    const detected = sniff(data, filename);
    if (
      !data.length ||
      data.length > SUPPORT_ATTACHMENT_MAX_BYTES ||
      data.toString('base64') !== file.data ||
      detected?.mime !== file.mediaType
    )
      throw ApiError.validation([{ field: 'attachment', message: 'Invalid PDF or image attachment.' }]);
    return { data, filename, mediaType: file.mediaType, size: data.length };
  }

  private async detail(tx: Tx, ticket: Ticket): Promise<SupportTicket> {
    const messages = await tx
      .select({
        id: supportMessages.id,
        author: supportMessages.author,
        message: supportMessages.message,
        createdAt: supportMessages.createdAt,
      })
      .from(supportMessages)
      .where(eq(supportMessages.ticketId, ticket.id))
      .orderBy(asc(supportMessages.createdAt), asc(supportMessages.id));
    const [attachment] = await tx
      .select(attachmentMetadata)
      .from(supportAttachments)
      .where(eq(supportAttachments.ticketId, ticket.id));
    return {
      ...summary(ticket),
      messages: messages.map((entry) => ({ ...entry, createdAt: entry.createdAt.toISOString() })),
      attachment: attachment ?? null,
    };
  }

  private async ticket(tx: Tx, actor: SupportActor, id: string, lock = false): Promise<Ticket> {
    const query = tx
      .select()
      .from(supportTickets)
      .where(and(eq(supportTickets.id, id), this.ownerScope(actor)));
    const [ticket] = await (lock ? query.for('update') : query);
    if (!ticket) throw ApiError.notFound('The support ticket');
    return ticket;
  }

  private async update(tx: Tx, ticket: Ticket, status: Ticket['status']): Promise<Ticket> {
    const [updated] = await tx
      .update(supportTickets)
      .set({ status, updatedAt: new Date() })
      .where(eq(supportTickets.id, ticket.id))
      .returning();
    if (!updated) throw ApiError.notFound('The support ticket');
    return updated;
  }

  private ownerScope(actor: SupportActor) {
    return actor.staff ? undefined : eq(supportTickets.requesterId, actor.userId);
  }

  private run<T>(actor: SupportActor, work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.uow.run({ userId: actor.userId, workspaceId: null }, ({ tx }) => work(tx));
  }

  private record(tx: Tx, action: string, id: string, status?: Ticket['status']) {
    return this.audit.write(tx, {
      action,
      resourceId: id,
      resourceType: 'support_ticket',
      ...(status ? { changes: { status } } : {}),
    });
  }
}
