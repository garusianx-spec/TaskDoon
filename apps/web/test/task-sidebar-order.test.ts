import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { USERS } from '@/data/workspace';
import { BUILT_IN_COLUMNS } from '@/data/reference';
import { TaskSidebar } from '@/features/board/components/TaskSidebar';
import { KanbanBoard } from '@/features/board/components/KanbanBoard';

describe('TaskSidebar section order', () => {
  it('renders Projects -> Smart Views -> Departments -> Archive/Trash in order', () => {
    const html = renderToStaticMarkup(
      createElement(TaskSidebar, {
        tasks: [],
        smartView: 'all',
        projectFilterId: null,
        currentUserId: USERS[0]!.id,
        onSmartViewChange: vi.fn(),
        onProjectChange: vi.fn(),
        onCreateProject: vi.fn(),
        onOpenTrash: vi.fn(),
      }),
    );

    const projectsIdx = html.indexOf('aria-label="درخت پروژه‌ها"');
    const smartViewsIdx = html.indexOf('aria-label="نماهای هوشمند"');
    const departmentsIdx = html.indexOf('aria-label="فیلتر دپارتمان"');
    const trashIdx = html.indexOf('آرشیو / سطل زباله');

    expect(projectsIdx).toBeGreaterThan(-1);
    expect(smartViewsIdx).toBeGreaterThan(projectsIdx);
    expect(departmentsIdx).toBeGreaterThan(smartViewsIdx);
    expect(trashIdx).toBeGreaterThan(departmentsIdx);
  });

  it('renders Done column on KanbanBoard without the floating «نمایش ستون انجام شد» button', () => {
    const html = renderToStaticMarkup(
      createElement(KanbanBoard, {
        tasks: [],
        allTasks: [],
        columns: BUILT_IN_COLUMNS,
        onOpenTask: vi.fn(),
        onMoveTask: vi.fn(),
        onToggleComplete: vi.fn(),
        onCreateTask: vi.fn(),
        onAddColumn: vi.fn(),
        onRenameColumn: vi.fn(),
        onRemoveColumn: vi.fn(),
        selectedTaskId: null,
        onAnnounce: vi.fn(),
      }),
    );
    expect(html).toContain('ستون انجام شد');
    expect(html).not.toContain('نمایش ستون انجام شد');
  });
});
