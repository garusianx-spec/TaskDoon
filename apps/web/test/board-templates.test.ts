import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEPARTMENTS } from '@/data/reference';
import { USERS } from '@/data/workspace';
import {
  BOARD_TEMPLATE_OPTIONS,
  resolveTemplateColumns,
  validateColumnTitle,
} from '@/features/board/lib/board-templates';
import { ProjectBoardTemplateStep } from '@/features/board/components/ProjectBoardTemplateStep';
import { workspaceReducer } from '@/store/workspace-reducer';
import { INITIAL_WORKSPACE_STATE } from '@/store/initial-state';

describe('board column templates', () => {
  it('builds the 3 standard Kanban columns by default', () => {
    const result = resolveTemplateColumns({
      template: 'kanban',
      selectedDepartmentIds: [],
      allDepartments: DEPARTMENTS,
      selectedMemberIds: [],
      allMembers: USERS,
      currentUserId: USERS[0]!.id,
      includeFriday: false,
      customColumns: [],
    });
    expect(result.columns.map((c) => c.title)).toEqual(['برای انجام', 'در حال انجام', 'انجام شده']);
  });

  it('builds columns from selected departments and falls back to workspace departments when none selected', () => {
    const selected = resolveTemplateColumns({
      template: 'departments',
      selectedDepartmentIds: [DEPARTMENTS[0]!.id, DEPARTMENTS[1]!.id],
      allDepartments: DEPARTMENTS,
      selectedMemberIds: [],
      allMembers: USERS,
      currentUserId: USERS[0]!.id,
      includeFriday: false,
      customColumns: [],
    });
    expect(selected.usedWorkspaceDepartmentsFallback).toBe(false);
    expect(selected.columns.map((c) => c.title)).toEqual([DEPARTMENTS[0]!.name, DEPARTMENTS[1]!.name]);

    const fallback = resolveTemplateColumns({
      template: 'departments',
      selectedDepartmentIds: [],
      allDepartments: DEPARTMENTS,
      selectedMemberIds: [],
      allMembers: USERS,
      currentUserId: USERS[0]!.id,
      includeFriday: false,
      customColumns: [],
    });
    expect(fallback.usedWorkspaceDepartmentsFallback).toBe(true);
    expect(fallback.columns.length).toBe(DEPARTMENTS.length);
  });

  it('builds columns from team members including creator first and caps at 20', () => {
    const manyUsers = Array.from({ length: 24 }, (_, idx) => ({
      ...USERS[0]!,
      id: `u-${idx}`,
      name: `عضو ${idx + 1}`,
      fullName: `عضو ${idx + 1}`,
    }));
    const result = resolveTemplateColumns({
      template: 'members',
      selectedDepartmentIds: [],
      allDepartments: DEPARTMENTS,
      selectedMemberIds: manyUsers.map((u) => u.id),
      allMembers: manyUsers,
      currentUserId: manyUsers[0]!.id,
      includeFriday: false,
      customColumns: [],
    });
    expect(result.columns.length).toBe(20);
    expect(result.truncatedCount).toBe(4);
    expect(result.columns[0]!.title).toBe('عضو 1');
  });

  it('builds weekdays Saturday–Thursday and optionally includes Friday', () => {
    const sixDays = resolveTemplateColumns({
      template: 'weekdays',
      selectedDepartmentIds: [],
      allDepartments: DEPARTMENTS,
      selectedMemberIds: [],
      allMembers: USERS,
      currentUserId: USERS[0]!.id,
      includeFriday: false,
      customColumns: [],
    });
    expect(sixDays.columns.map((c) => c.title)).toEqual([
      'شنبه',
      'یک‌شنبه',
      'دوشنبه',
      'سه‌شنبه',
      'چهارشنبه',
      'پنج‌شنبه',
    ]);

    const sevenDays = resolveTemplateColumns({
      template: 'weekdays',
      selectedDepartmentIds: [],
      allDepartments: DEPARTMENTS,
      selectedMemberIds: [],
      allMembers: USERS,
      currentUserId: USERS[0]!.id,
      includeFriday: true,
      customColumns: [],
    });
    expect(sevenDays.columns.at(-1)?.title).toBe('جمعه');
  });

  it('validates custom column titles for empty, duplicate, and >40 chars', () => {
    expect(validateColumnTitle('   ', [])).toBe('نام ستون را وارد کنید.');
    expect(validateColumnTitle('ا'.repeat(41), [])).toContain('۴۰');
    expect(validateColumnTitle('  تست  اول ', ['تست اول'])).toBe('این نام ستون تکراری است.');
    expect(validateColumnTitle('در انتظار تایید', ['تست اول'])).toBeNull();
  });

  it('creates custom boardColumns in workspaceReducer when draft.columns is provided', () => {
    const next = workspaceReducer(INITIAL_WORKSPACE_STATE, {
      type: 'create-project',
      projectId: 'proj-tpl-1',
      ownerId: USERS[0]!.id,
      draft: {
        name: 'پروژه الگو',
        key: 'TPL',
        color: 'brand',
        departmentId: 'product',
        description: '',
        columns: [
          { title: 'شروع', tone: 'blue', status: 'todo' },
          { title: 'پایان', tone: 'green', status: 'done' },
        ],
      },
    });
    const createdCols = next.boardColumns.filter((c) => c.projectId === 'proj-tpl-1');
    expect(createdCols.map((c) => c.title)).toEqual(['شروع', 'پایان']);
    expect(createdCols.map((c) => c.tone)).toEqual(['blue', 'green']);
  });

  it('renders Step 2 radiogroup, helper text, and custom column builder cleanly', () => {
    const html = renderToStaticMarkup(
      createElement(ProjectBoardTemplateStep, {
        template: 'custom',
        onTemplateChange: vi.fn(),
        includeFriday: false,
        onIncludeFridayChange: vi.fn(),
        columns: [],
        truncatedCount: 0,
        usedWorkspaceDepartmentsFallback: false,
        customColumns: [],
        customTitle: '',
        onCustomTitleChange: vi.fn(),
        customTone: 'gray',
        onCustomToneChange: vi.fn(),
        customColumnError: null,
        customTitleRef: { current: null },
        onAddCustomColumn: vi.fn(),
        onRenameCustomColumn: vi.fn(),
        onRemoveCustomColumn: vi.fn(),
        saving: false,
      }),
    );
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain(BOARD_TEMPLATE_OPTIONS[4]!.helperText);
    expect(html).toContain('مشخصات ستون');
    expect(html).toContain('نام ستون');
    expect(html).toContain('انتخاب رنگ');
    expect(html).toContain('افزودن ستون');
  });
});
