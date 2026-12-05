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
  high: { label: 'بالا', colors: 'bg-tag-amber-subtle text-tag-amber-ink' },
  urgent: { label: 'فوری', colors: 'bg-tag-red-subtle text-tag-red-ink' },
};
const statusStyles: Record<SupportStatus, { label: string; colors: string }> = {
  open: { label: 'باز', colors: 'bg-tag-blue-subtle text-tag-blue-ink' },
  reviewing: { label: 'در حال بررسی', colors: priorityStyles.high.colors },
  answered: {
    label: 'پاسخ‌داده‌شده',
    colors: 'bg-tag-green-subtle text-tag-green-ink',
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
