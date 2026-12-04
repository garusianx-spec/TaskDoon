import { check, index, integer, pgTable, text, unique, uuid, varchar } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import {
  SUPPORT_ATTACHMENT_TYPES,
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  SUPPORT_STATUSES,
} from '@taskin/contracts';
import { bytea, createdAt, updatedAt, uuidPk } from './columns.js';
import { users } from './identity.js';

export const supportTickets = pgTable(
  'support_tickets',
  {
    id: uuidPk(),
    number: integer().notNull().generatedAlwaysAsIdentity(),
    requesterId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    subject: varchar({ length: 140 }).notNull(),
    category: text({ enum: SUPPORT_CATEGORIES }).notNull(),
    priority: text({ enum: SUPPORT_PRIORITIES }).notNull(),
    status: text({ enum: SUPPORT_STATUSES }).notNull().default('open'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('support_ticket_number_uq').on(t.number),
    index('support_ticket_requester_idx').on(t.requesterId, t.updatedAt, t.id),
    index('support_ticket_updated_idx').on(t.updatedAt, t.id),
    check(
      'support_ticket_category_check',
      sql`${t.category} in ('technical', 'billing', 'suggestion', 'other')`,
    ),
    check('support_ticket_priority_check', sql`${t.priority} in ('normal', 'high', 'urgent')`),
    check('support_ticket_status_check', sql`${t.status} in ('open', 'reviewing', 'answered', 'closed')`),
  ],
);

export const supportMessages = pgTable(
  'support_messages',
  {
    id: uuidPk(),
    ticketId: uuid()
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    authorId: uuid().references(() => users.id, { onDelete: 'set null' }),
    author: text({ enum: ['requester', 'support'] }).notNull(),
    message: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('support_message_ticket_idx').on(t.ticketId, t.createdAt, t.id),
    check('support_message_author_check', sql`${t.author} in ('requester', 'support')`),
    check('support_message_length_check', sql`length(${t.message}) between 1 and 4000`),
  ],
);

// A single small upload is written atomically with the ticket and follows its retention.
export const supportAttachments = pgTable(
  'support_attachments',
  {
    ticketId: uuid()
      .primaryKey()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    filename: varchar({ length: 180 }).notNull(),
    mediaType: text({ enum: SUPPORT_ATTACHMENT_TYPES }).notNull(),
    size: integer().notNull(),
    data: bytea().notNull(),
  },
  (t) => [
    check(
      'support_attachment_size_check',
      sql`${t.size} between 1 and 524288 and ${t.size} = octet_length(${t.data})`,
    ),
  ],
);
