import { sql } from 'drizzle-orm';
import { bigint, boolean, check, pgTable, text, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { createdAt, uuidPk } from './columns.js';
import { users } from './identity.js';

export const shortLinks = pgTable(
  'short_links',
  {
    id: uuidPk(),
    code: varchar({ length: 32 }).notNull(),
    targetUrl: text().notNull(),
    title: varchar({ length: 160 }),
    description: varchar({ length: 500 }),
    clicks: bigint({ mode: 'number' }).notNull().default(0),
    isActive: boolean().notNull().default(true),
    createdBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('short_links_code_uq').on(t.code),
    check('short_links_code_check', sql`${t.code} ~ '^[a-z0-9][a-z0-9-]{2,31}$'`),
    check('short_links_target_check', sql`length(${t.targetUrl}) <= 2048 and ${t.targetUrl} ~ '^https?://'`),
    check('short_links_clicks_check', sql`${t.clicks} between 0 and 9007199254740991`),
  ],
);
