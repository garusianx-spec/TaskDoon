import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  normalizeShortLinkUrl,
  SHORT_LINK_CODE_PATTERN,
  type ShortLinkCreateBody,
  type ShortLinkPage,
  type ShortLinkUpdateBody,
  type ShortLinkView,
} from '@taskin/contracts';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { shortLinks } from '../../platform/db/schema/all.js';
import { UnitOfWork, type Unit } from '../../platform/db/unit-of-work.js';
import { ApiError } from '../../platform/http/api-error.js';
import { PlatformAuditWriter } from './platform-audit.writer.js';
import type { PlatformAdmin } from './platform-admin.guard.js';

function destination(input: string): string {
  const url = normalizeShortLinkUrl(input);
  if (!url) throw ApiError.validation([{ field: 'targetUrl', message: 'Enter a valid HTTP or HTTPS URL.' }]);
  return url;
}

function view(row: typeof shortLinks.$inferSelect): ShortLinkView {
  return { ...row, createdAt: row.createdAt.toISOString() };
}

@Injectable()
export class ShortLinksService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly audit: PlatformAuditWriter,
  ) {}

  async list(
    admin: PlatformAdmin,
    { q, status, page = 1 }: { q?: string; status?: 'active' | 'inactive'; page?: number },
  ): Promise<ShortLinkPage> {
    const limit = 25;
    const pattern = q?.trim().replace(/[\\%_]/g, '\\$&');
    const matches = pattern ? `%${pattern}%` : undefined;
    const rows = await this.run(admin, ({ tx }) =>
      tx
        .select()
        .from(shortLinks)
        .where(
          and(
            status ? eq(shortLinks.isActive, status === 'active') : undefined,
            matches
              ? or(
                  ilike(shortLinks.title, matches),
                  ilike(shortLinks.code, matches),
                  ilike(shortLinks.targetUrl, matches),
                )
              : undefined,
          ),
        )
        .orderBy(desc(shortLinks.id))
        .limit(limit + 1)
        .offset((page - 1) * limit),
    );
    return { items: rows.slice(0, limit).map(view), hasMore: rows.length > limit };
  }

  async get(admin: PlatformAdmin, id: string): Promise<ShortLinkView> {
    const [row] = await this.run(admin, ({ tx }) =>
      tx.select().from(shortLinks).where(eq(shortLinks.id, id)),
    );
    if (!row) throw ApiError.notFound('The short link');
    return view(row);
  }

  async create(admin: PlatformAdmin, input: ShortLinkCreateBody): Promise<ShortLinkView> {
    const targetUrl = destination(input.targetUrl);
    return this.run(admin, async (unit) => {
      for (let attempt = 0; attempt < 4; attempt++) {
        const [row] = await unit.tx
          .insert(shortLinks)
          .values({
            code: input.code ?? randomBytes(6).toString('hex'),
            targetUrl,
            title: input.title?.trim() || null,
            description: input.description?.trim() || null,
            createdBy: admin.userId,
          })
          .onConflictDoNothing({ target: shortLinks.code })
          .returning();
        if (row) {
          await this.record(admin, unit, 'create', row.id);
          return view(row);
        }
        if (input.code) throw new ApiError('CONFLICT', 'The short link code already exists.');
      }
      throw new ApiError('SERVICE_UNAVAILABLE', 'A unique short link code could not be allocated.');
    });
  }

  async update(admin: PlatformAdmin, id: string, input: ShortLinkUpdateBody): Promise<ShortLinkView> {
    const updates = {
      targetUrl: input.targetUrl === undefined ? undefined : destination(input.targetUrl),
      title: input.title === undefined ? undefined : input.title?.trim() || null,
      description: input.description === undefined ? undefined : input.description?.trim() || null,
      isActive: input.isActive,
    };
    if (Object.values(updates).every((value) => value === undefined))
      throw ApiError.validation([], 'Supply at least one field to update.');

    return this.run(admin, async (unit) => {
      const [row] = await unit.tx.update(shortLinks).set(updates).where(eq(shortLinks.id, id)).returning();
      if (!row) throw ApiError.notFound('The short link');
      await this.record(admin, unit, 'update', row.id);
      return view(row);
    });
  }

  async delete(admin: PlatformAdmin, id: string): Promise<void> {
    await this.run(admin, async (unit) => {
      const [row] = await unit.tx
        .delete(shortLinks)
        .where(eq(shortLinks.id, id))
        .returning({ id: shortLinks.id });
      if (!row) throw ApiError.notFound('The short link');
      await this.record(admin, unit, 'delete', row.id);
    });
  }

  async resolve(code: string, countClick: boolean): Promise<string> {
    if (!SHORT_LINK_CODE_PATTERN.test(code)) throw ApiError.notFound('The short link');
    const target = await this.uow.run({ workspaceId: null, userId: null }, async ({ tx }) => {
      const result = await tx.execute<{ target_url: string | null }>(
        sql`select app.resolve_short_link(${code}, ${countClick}) as target_url`,
      );
      return result.rows[0]?.target_url;
    });
    if (!target) throw ApiError.notFound('The short link');
    return target;
  }

  private run<T>(admin: PlatformAdmin, work: (unit: Unit) => Promise<T>): Promise<T> {
    return this.uow.run({ workspaceId: null, userId: admin.userId }, work);
  }

  private record(admin: PlatformAdmin, unit: Unit, action: 'create' | 'update' | 'delete', id: string) {
    return this.audit.record(
      admin,
      { action: `admin.short_link.${action}`, resourceType: 'short_link', resourceId: id },
      unit,
    );
  }
}
