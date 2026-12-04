import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { USERS } from '@/data/workspace';
import { TaskSidebar } from '@/features/board/components/TaskSidebar';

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
});
