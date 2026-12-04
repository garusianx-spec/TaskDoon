import { describe, expect, it, vi } from 'vitest';
import { toMeUser, UsersService } from '../../src/modules/users/users.service.js';

describe('per-user theme preferences on /me', () => {
  it('maps themeMode and themeAccent on toMeUser with null fallback', () => {
    const baseUser = {
      id: 'u-1',
      phone: '+989121234567',
      email: null,
      phoneVerifiedAt: null,
      emailVerifiedAt: null,
      fullName: 'کاربر آزمایشی',
      avatarKey: null,
      avatarTone: 'brand' as const,
      locale: 'fa-IR',
      timeZone: 'Asia/Tehran',
      themeMode: null,
      themeAccent: null,
      passwordHash: null,
      passwordChangedAt: null,
      failedPasswordAttempts: 0,
      lockedUntil: null,
      securityVersion: 1,
      status: 'active' as const,
      isPlatformAdmin: false,
      adminSetupRequired: false,
      platformAdminRole: null,
      platformAdminStatus: 'ACTIVE' as const,
      passwordResetRequired: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };

    expect(toMeUser(baseUser)).toMatchObject({
      themeMode: null,
      themeAccent: null,
    });

    expect(toMeUser({ ...baseUser, themeMode: 'dark', themeAccent: 'violet' })).toMatchObject({
      themeMode: 'dark',
      themeAccent: 'violet',
    });
  });

  it('persists themeMode and themeAccent via UsersService.update', async () => {
    const before = {
      id: 'u-1',
      phone: '+989121234567',
      email: null,
      phoneVerifiedAt: null,
      emailVerifiedAt: null,
      fullName: 'کاربر آزمایشی',
      avatarKey: null,
      avatarTone: 'brand' as const,
      locale: 'fa-IR',
      timeZone: 'Asia/Tehran',
      themeMode: null,
      themeAccent: null,
      passwordHash: null,
      passwordChangedAt: null,
      failedPasswordAttempts: 0,
      lockedUntil: null,
      securityVersion: 1,
      status: 'active' as const,
      isPlatformAdmin: false,
      adminSetupRequired: false,
      platformAdminRole: null,
      platformAdminStatus: 'ACTIVE' as const,
      passwordResetRequired: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };

    const setSpy = vi.fn(() => ({
      where: vi.fn(() => ({
        returning: vi.fn().mockResolvedValue([{ ...before, themeMode: 'dark', themeAccent: 'teal' }]),
      })),
    }));

    const tx = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            for: vi.fn().mockResolvedValue([before]),
          })),
        })),
      })),
      update: vi.fn(() => ({ set: setSpy })),
    };

    const uow = {
      run: vi.fn(async (_ctx: unknown, fn: (unit: { tx: typeof tx }) => Promise<unknown>) => fn({ tx })),
    };
    const audit = { write: vi.fn().mockResolvedValue(undefined) };
    const storage = { presignGet: vi.fn(), delete: vi.fn().mockResolvedValue(undefined) };
    const icons = { copyAvatar: vi.fn() };

    const service = new UsersService(uow as never, audit as never, storage as never, icons as never);
    const updated = await service.update('u-1', { themeMode: 'dark', themeAccent: 'teal' });

    expect(setSpy).toHaveBeenCalledWith(expect.objectContaining({ themeMode: 'dark', themeAccent: 'teal' }));
    expect(updated.themeMode).toBe('dark');
    expect(updated.themeAccent).toBe('teal');
  });
});
