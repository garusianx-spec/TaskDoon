import type { SupportCategory, SupportPriority, SupportStatus } from '@taskin/contracts';
import { cn } from '@/lib/utils';

export const categoryLabels: Record<SupportCategory, string> = {
  technical: 'مشکل فنی',
  billing: 'مالی و اشتراک',
  suggestion: 'پیشنهاد',
  other: 'سایر',
};
const priorityStyles: Record<SupportPriority, { label: string; colors: string }> = {
  normal: { label: 'عادی', colors: 'bg-sunken text-fg-primary' },
  high: { label: 'بالا', colors: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200' },
  urgent: { label: 'فوری', colors: 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200' },
};
const statusStyles: Record<SupportStatus, { label: string; colors: string }> = {
  open: { label: 'باز', colors: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200' },
  reviewing: { label: 'در حال بررسی', colors: priorityStyles.high.colors },
  answered: {
    label: 'پاسخ‌داده‌شده',
    colors: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  },
  closed: { label: 'بسته', colors: priorityStyles.normal.colors },
};
export const priorityOptions = Object.entries(priorityStyles).map(([value, entry]) => ({
  value: value as SupportPriority,
  label: entry.label,
}));
export const categoryOptions = Object.entries(categoryLabels).map(([value, label]) => ({
  value: value as SupportCategory,
  label,
}));

export function SupportLabel({ status, priority }: { status?: SupportStatus; priority?: SupportPriority }) {
  const entry = status ? statusStyles[status] : priorityStyles[priority ?? 'normal'];
  return (
    <span className={cn('inline-flex shrink-0 rounded-md px-2 py-1 text-caption font-medium', entry.colors)}>
      {entry.label}
    </span>
  );
}
