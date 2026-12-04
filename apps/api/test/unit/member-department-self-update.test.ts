import { describe, expect, it, vi } from 'vitest';
import { MembersService } from '../../src/modules/workspaces/members.service.js';
import type { MembershipContext } from '../../src/platform/http/request.js';

describe('MembersService.updateMyDepartment', () => {
  const actor = {
    workspaceId: 'ws-1',
    userId: 'user-1',
    roleKey: 'member',
    rank: 30,
    isOwner: false,
    ownerUserId: 'owner-1',
  } as MembershipContext;

  it('updates the caller departmentId by matching departmentName and writes an audit entry', async () => {
    const setSpy = vi.fn(() => ({ where: vi.fn().mockResolvedValue(undefined) }));
    const audit = { write: vi.fn().mockResolvedValue(undefined) };
    const presence = { online: vi.fn().mockResolvedValue(new Set(['user-1'])) };
    const storage = { presignGet: vi.fn() };

    const memberRow = {
      workspaceId: 'ws-1',
      userId: 'user-1',
      roleId: 'role-1',
      departmentId: 'dept-eng',
      jobTitle: '',
      status: 'active' as const,
      presenceStatus: 'online' as const,
      statusMessage: '',
      joinedAt: new Date('2026-01-01T00:00:00.000Z'),
      leftAt: null,
    };
    const userRow = {
      id: 'user-1',
      fullName: 'مهدی تست',
      phone: '+989121234567',
      email: 'mehdi@taskdoon.ir',
      avatarTone: 'brand' as const,
      avatarKey: null,
    };

    let selectCall = 0;
    const tx = {
      select: vi.fn(() => {
        selectCall += 1;
        if (selectCall === 1) {
          return {
            from: vi.fn(() => ({
              where: vi.fn().mockResolvedValue([{ id: 'dept-eng' }]),
            })),
          };
        }
        return {
          from: vi.fn(() => ({
            innerJoin: vi.fn(() => ({
              innerJoin: vi.fn(() => ({
                where: vi.fn().mockResolvedValue([{ m: memberRow, u: userRow, roleKey: 'member' }]),
              })),
            })),
          })),
        };
      }),
      update: vi.fn(() => ({ set: setSpy })),
    };

    const uow = {
      run: vi.fn(async (_ctx: unknown, fn: (unit: { tx: typeof tx }) => Promise<unknown>) => fn({ tx })),
    };

    const service = new MembersService(
      uow as never,
      audit as never,
      {} as never,
      {} as never,
      {} as never,
      storage as never,
      presence as never,
      { emit: vi.fn() } as never,
    );

    const view = await service.updateMyDepartment(actor, { departmentName: 'مهندسی و توسعه' });

    expect(setSpy).toHaveBeenCalledWith({ departmentId: 'dept-eng' });
    expect(audit.write).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: 'member.department.update',
        workspaceId: 'ws-1',
        resourceId: 'user-1',
        changes: { after: { departmentId: 'dept-eng' } },
      }),
    );
    expect(view.departmentId).toBe('dept-eng');
  });
});
