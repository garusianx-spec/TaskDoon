import type { Department, ProjectColumnInput, TagTone, User } from '@taskin/contracts';

export type BoardTemplateId = 'kanban' | 'departments' | 'members' | 'weekdays' | 'custom';

export interface BoardTemplateOption {
  readonly id: BoardTemplateId;
  readonly label: string;
  readonly helperText: string;
}

export const BOARD_TEMPLATE_OPTIONS: readonly BoardTemplateOption[] = [
  {
    id: 'kanban',
    label: 'کانبان',
    helperText: 'از لیست‌های پیش‌فرض "برای انجام"، "در حال انجام" و "انجام شده" استفاده نمایید.',
  },
  {
    id: 'departments',
    label: 'واحدهای سازمانی',
    helperText:
      'در صورتی که برای انجام وظایف، واحدهای مختلف سازمان مشارکت داشته باشند، می‌توانید از این الگو استفاده نمایید.',
  },
  {
    id: 'members',
    label: 'اعضای تیم',
    helperText: 'بر اساس هر یک از اعضای تیم خود، لیست وظایف ایشان را ایجاد نمایید.',
  },
  {
    id: 'weekdays',
    label: 'روزهای هفته',
    helperText: 'کارها و برنامه‌های تیم را بر اساس روزهای هفته از شنبه تا پنج‌شنبه سازمان‌دهی کنید.',
  },
  {
    id: 'custom',
    label: 'دلخواه',
    helperText: 'عناوین لیست‌ها را بر اساس چرخه فرآیندهای خود ایجاد کنید.',
  },
];

export const COLUMN_TONE_OPTIONS: readonly { readonly id: TagTone; readonly label: string }[] = [
  { id: 'gray', label: 'خاکستری' },
  { id: 'blue', label: 'آبی' },
  { id: 'teal', label: 'سبزآبی' },
  { id: 'green', label: 'سبز' },
  { id: 'amber', label: 'کهربایی' },
  { id: 'red', label: 'قرمز' },
  { id: 'pink', label: 'صورتی' },
  { id: 'violet', label: 'بنفش' },
];

export const KANBAN_TEMPLATE_COLUMNS: readonly ProjectColumnInput[] = [
  { title: 'برای انجام', tone: 'gray', status: 'todo' },
  { title: 'در حال انجام', tone: 'blue', status: 'in-progress' },
  { title: 'انجام شده', tone: 'green', status: 'done' },
];

const WEEKDAY_TITLES = ['شنبه', 'یک‌شنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه'] as const;

export const MAX_BOARD_COLUMNS = 20;
export const MAX_COLUMN_TITLE_LENGTH = 40;

export function normalizeColumnTitle(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function validateColumnTitle(rawTitle: string, existingTitles: readonly string[]): string | null {
  const title = normalizeColumnTitle(rawTitle);
  if (!title) return 'نام ستون را وارد کنید.';
  if (title.length > MAX_COLUMN_TITLE_LENGTH) {
    return 'نام ستون نباید بیشتر از ۴۰ کاراکتر باشد.';
  }
  const normalizedKey = title.toLocaleLowerCase('fa-IR');
  if (
    existingTitles.some(
      (existing) => normalizeColumnTitle(existing).toLocaleLowerCase('fa-IR') === normalizedKey,
    )
  ) {
    return 'این نام ستون تکراری است.';
  }
  return null;
}

function deduplicateColumns(columns: readonly ProjectColumnInput[]): {
  readonly columns: readonly ProjectColumnInput[];
  readonly truncatedCount: number;
} {
  const seen = new Set<string>();
  const unique: ProjectColumnInput[] = [];
  for (const column of columns) {
    const title = normalizeColumnTitle(column.title);
    if (!title) continue;
    const key = title.toLocaleLowerCase('fa-IR');
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push({ ...column, title: title.slice(0, MAX_COLUMN_TITLE_LENGTH) });
  }
  const truncatedCount = Math.max(0, unique.length - MAX_BOARD_COLUMNS);
  return {
    columns: unique.slice(0, MAX_BOARD_COLUMNS),
    truncatedCount,
  };
}

export function resolveTemplateColumns(input: {
  readonly template: BoardTemplateId;
  readonly selectedDepartmentIds: readonly string[];
  readonly allDepartments: readonly Department[];
  readonly selectedMemberIds: readonly string[];
  readonly allMembers: readonly User[];
  readonly currentUserId: string;
  readonly includeFriday: boolean;
  readonly customColumns: readonly ProjectColumnInput[];
}): {
  readonly columns: readonly ProjectColumnInput[];
  readonly truncatedCount: number;
  readonly usedWorkspaceDepartmentsFallback: boolean;
} {
  switch (input.template) {
    case 'kanban':
      return {
        columns: KANBAN_TEMPLATE_COLUMNS,
        truncatedCount: 0,
        usedWorkspaceDepartmentsFallback: false,
      };
    case 'departments': {
      const selected = input.selectedDepartmentIds
        .map((id) => input.allDepartments.find((entry) => entry.id === id))
        .filter((entry): entry is Department => Boolean(entry));
      const source = selected.length > 0 ? selected : input.allDepartments;
      const { columns, truncatedCount } = deduplicateColumns(
        source.map((dept) => ({ title: dept.name, tone: 'blue' as const, status: 'todo' as const })),
      );
      return {
        columns,
        truncatedCount,
        usedWorkspaceDepartmentsFallback: selected.length === 0 && input.allDepartments.length > 0,
      };
    }
    case 'members': {
      const orderedIds = [
        input.currentUserId,
        ...input.selectedMemberIds.filter((id) => id !== input.currentUserId),
      ];
      const members = orderedIds
        .map((id) => input.allMembers.find((entry) => entry.id === id))
        .filter((entry): entry is User => Boolean(entry));
      const { columns, truncatedCount } = deduplicateColumns(
        members.map((member) => ({ title: member.fullName, tone: 'gray' as const, status: 'todo' as const })),
      );
      return {
        columns,
        truncatedCount,
        usedWorkspaceDepartmentsFallback: false,
      };
    }
    case 'weekdays': {
      const titles = input.includeFriday ? [...WEEKDAY_TITLES, 'جمعه'] : [...WEEKDAY_TITLES];
      return {
        columns: titles.map((title) => ({ title, tone: 'gray' as const, status: 'todo' as const })),
        truncatedCount: 0,
        usedWorkspaceDepartmentsFallback: false,
      };
    }
    case 'custom': {
      const { columns, truncatedCount } = deduplicateColumns(input.customColumns);
      return {
        columns,
        truncatedCount,
        usedWorkspaceDepartmentsFallback: false,
      };
    }
  }
}
