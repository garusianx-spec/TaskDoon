import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PERMISSION_MATRIX } from '@taskin/contracts';
import { USERS } from '@/data/workspace';

let mockRole: 'member' | 'admin' = 'member';
let mockOwner = false;
let mockCanCreateBoard = false;

vi.mock('next/navigation', () => ({
  usePathname: () => '/tasks',
}));

vi.mock('@/components/overlays/OverlayProvider', () => ({
  useOverlays: () => ({
    open: vi.fn(),
    openTaskComposer: vi.fn(),
  }),
}));

vi.mock('@/store/WorkspaceProvider', () => ({
  useWorkspace: () => ({
    state: {
      smartView: 'all',
      projectFilterId: null,
      projects: [],
      permissions: {
        ...DEFAULT_PERMISSION_MATRIX,
        member: {
          ...DEFAULT_PERMISSION_MATRIX.member,
          boards: {
            ...DEFAULT_PERMISSION_MATRIX.member.boards,
            create: mockCanCreateBoard,
          },
        },
      },
    },
    dispatch: vi.fn(),
    currentUser: { ...USERS[0]!, role: mockRole },
    isWorkspaceOwner: mockOwner,
  }),
}));

import { TaskSidebarContainer } from '@/features/board/components/TaskSidebarContainer';
import { QuickCreateMenu } from '@/components/layout/QuickCreateMenu';

describe('boards:create RBAC on /tasks and quick-create menu', () => {
  it('hides «پروژه جدید» when role lacks boards.create permission', () => {
    mockRole = 'member';
    mockOwner = false;
    mockCanCreateBoard = false;

    const sidebarHtml = renderToStaticMarkup(
      createElement(TaskSidebarContainer, { tasks: [], currentUserId: USERS[0]!.id }),
    );
    const menuHtml = renderToStaticMarkup(createElement(QuickCreateMenu, { close: vi.fn() }));

    expect(sidebarHtml).not.toContain('پروژه جدید');
    expect(sidebarHtml).not.toContain('نخستین پروژه را بسازید');
    expect(menuHtml).not.toContain('پروژه جدید');
  });

  it('shows «پروژه جدید» for roles with boards.create permission', () => {
    mockRole = 'admin';
    mockOwner = false;
    mockCanCreateBoard = true;

    const sidebarHtml = renderToStaticMarkup(
      createElement(TaskSidebarContainer, { tasks: [], currentUserId: USERS[0]!.id }),
    );
    const menuHtml = renderToStaticMarkup(createElement(QuickCreateMenu, { close: vi.fn() }));

    expect(sidebarHtml).toContain('پروژه جدید');
    expect(sidebarHtml).toContain('نخستین پروژه را بسازید');
    expect(menuHtml).toContain('پروژه جدید');
  });
});
