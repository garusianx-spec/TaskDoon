'use client';

import type { RefObject } from 'react';
import type { ProjectColumnInput, TagTone } from '@taskin/contracts';
import { toPersianDigits } from '@taskin/jalali';
import { Button, Input } from '@/components/ui';
import { AddIcon, CloseIcon } from '@/components/icons';
import {
  BOARD_TEMPLATE_OPTIONS,
  COLUMN_TONE_OPTIONS,
  MAX_COLUMN_TITLE_LENGTH,
  type BoardTemplateId,
} from '@/features/board/lib/board-templates';

const TONE_DOT_CLASS: Readonly<Record<TagTone, string>> = {
  gray: 'bg-zinc-400',
  blue: 'bg-blue-500',
  teal: 'bg-teal-500',
  green: 'bg-emerald-500',
  amber: 'bg-amber-500',
  red: 'bg-rose-500',
  pink: 'bg-pink-500',
  violet: 'bg-violet-500',
};

const TONE_BAR_CLASS: Readonly<Record<TagTone, string>> = {
  gray: 'bg-zinc-400/70',
  blue: 'bg-blue-500',
  teal: 'bg-teal-500',
  green: 'bg-emerald-500',
  amber: 'bg-amber-500',
  red: 'bg-rose-500',
  pink: 'bg-pink-500',
  violet: 'bg-violet-500',
};

export interface ProjectBoardTemplateStepProps {
  readonly template: BoardTemplateId;
  readonly onTemplateChange: (next: BoardTemplateId) => void;
  readonly includeFriday: boolean;
  readonly onIncludeFridayChange: (next: boolean) => void;
  readonly columns: readonly ProjectColumnInput[];
  readonly truncatedCount: number;
  readonly usedWorkspaceDepartmentsFallback: boolean;
  readonly customColumns: readonly ProjectColumnInput[];
  readonly customTitle: string;
  readonly onCustomTitleChange: (next: string) => void;
  readonly customTone: TagTone;
  readonly onCustomToneChange: (next: TagTone) => void;
  readonly customColumnError: string | null;
  readonly customTitleRef: RefObject<HTMLInputElement | null>;
  readonly onAddCustomColumn: () => void;
  readonly onRenameCustomColumn: (index: number, title: string) => void;
  readonly onRemoveCustomColumn: (index: number) => void;
  readonly saving: boolean;
}

export function ProjectBoardTemplateStep({
  template,
  onTemplateChange,
  includeFriday,
  onIncludeFridayChange,
  columns,
  truncatedCount,
  usedWorkspaceDepartmentsFallback,
  customColumns,
  customTitle,
  onCustomTitleChange,
  customTone,
  onCustomToneChange,
  customColumnError,
  customTitleRef,
  onAddCustomColumn,
  onRenameCustomColumn,
  onRemoveCustomColumn,
  saving,
}: ProjectBoardTemplateStepProps) {
  const activeOption =
    BOARD_TEMPLATE_OPTIONS.find((option) => option.id === template) ?? BOARD_TEMPLATE_OPTIONS[0]!;

  const handleRadioKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex = index;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % BOARD_TEMPLATE_OPTIONS.length;
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + BOARD_TEMPLATE_OPTIONS.length) % BOARD_TEMPLATE_OPTIONS.length;
    } else {
      return;
    }
    event.preventDefault();
    const nextOption = BOARD_TEMPLATE_OPTIONS[nextIndex]!;
    onTemplateChange(nextOption.id);
    const group = event.currentTarget.closest('[role="radiogroup"]');
    const target = group?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[nextIndex];
    target?.focus();
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span className="text-caption font-semibold text-fg-secondary">الگوی ستون‌های بورد</span>
        <div
          role="radiogroup"
          aria-label="الگوی ستون‌های بورد"
          className="grid grid-cols-2 gap-2 sm:grid-cols-5"
        >
          {BOARD_TEMPLATE_OPTIONS.map((option, index) => {
            const selected = option.id === template;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                tabIndex={selected ? 0 : -1}
                disabled={saving}
                onClick={() => onTemplateChange(option.id)}
                onKeyDown={(event) => handleRadioKeyDown(event, index)}
                className={`flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl border px-2 py-2 text-center text-caption font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                  selected
                    ? 'border-brand bg-brand-subtle text-fg-brand'
                    : 'border-secondary bg-surface text-fg-secondary hover:bg-hover'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-xl border border-secondary bg-sunken p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-caption leading-relaxed text-fg-secondary">{activeOption.helperText}</p>
          {template === 'weekdays' && (
            <button
              type="button"
              disabled={saving}
              aria-pressed={includeFriday}
              onClick={() => onIncludeFridayChange(!includeFriday)}
              className={`min-h-[36px] rounded-lg border px-2.5 py-1 text-micro font-medium transition-colors ${
                includeFriday
                  ? 'border-brand bg-brand-subtle text-fg-brand'
                  : 'border-secondary bg-surface text-fg-tertiary hover:bg-hover'
              }`}
            >
              {includeFriday ? 'حذف جمعه' : '+ افزودن جمعه'}
            </button>
          )}
        </div>

        {usedWorkspaceDepartmentsFallback && (
          <p className="text-micro text-fg-tertiary">
            دپارتمانی در مرحلهٔ قبل انتخاب نشد؛ ستون‌ها از دپارتمان‌های فضای کاری ساخته می‌شوند.
          </p>
        )}
        {truncatedCount > 0 && (
          <p className="text-status-waiting text-micro">
            به‌دلیل سقف {toPersianDigits(20)} ستون، {toPersianDigits(20)} مورد اول در بورد ساخته می‌شوند.
          </p>
        )}

        <div
          aria-label="پیش‌نمایش ستون‌های بورد"
          className="flex gap-2.5 overflow-x-auto pb-1 pt-1 scrollbar-thin"
        >
          {columns.length > 0 ? (
            columns.map((column, index) => {
              const tone = column.tone ?? 'gray';
              return (
                <div
                  key={`${column.title}-${index}`}
                  className="flex w-36 shrink-0 flex-col gap-2 rounded-xl border border-secondary bg-surface p-2.5"
                >
                  <div className={`h-1 w-full rounded-full ${TONE_BAR_CLASS[tone]}`} />
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="truncate text-caption font-semibold text-fg-primary">
                      {column.title}
                    </span>
                    <span className={`size-2 shrink-0 rounded-full ${TONE_DOT_CLASS[tone]}`} />
                  </div>
                  <div className="flex flex-col gap-1.5" aria-hidden="true">
                    <div className="h-7 rounded-lg border border-secondary/70 bg-sunken/70" />
                    <div className="h-5 w-4/5 rounded-lg border border-secondary/50 bg-sunken/50" />
                  </div>
                </div>
              );
            })
          ) : (
            <div className="flex w-full items-center justify-center rounded-xl border border-dashed border-secondary bg-surface/60 px-4 py-6 text-center text-caption text-fg-tertiary">
              هنوز ستونی اضافه نشده است؛ از بخش «مشخصات ستون» در پایین، ستون‌های بورد را اضافه کنید.
            </div>
          )}
        </div>
      </div>

      {template === 'custom' && (
        <div className="flex flex-col gap-3 rounded-xl border border-secondary bg-surface p-3.5">
          <h4 className="text-caption font-bold text-fg-primary">مشخصات ستون</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <Input
              ref={customTitleRef}
              label="نام ستون"
              value={customTitle}
              maxLength={MAX_COLUMN_TITLE_LENGTH}
              placeholder="مثلاً: در انتظار بررسی"
              onChange={(event) => onCustomTitleChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  onAddCustomColumn();
                }
              }}
              error={customColumnError ?? undefined}
              className="h-11"
            />
            <div className="flex items-end">
              <Button
                type="button"
                variant="secondary"
                className="min-h-[44px] w-full sm:w-auto"
                iconStart={<AddIcon size={16} />}
                onClick={onAddCustomColumn}
                disabled={saving}
              >
                افزودن ستون
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-micro font-semibold text-fg-tertiary">انتخاب رنگ</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="انتخاب رنگ ستون">
              {COLUMN_TONE_OPTIONS.map((toneOption) => {
                const active = customTone === toneOption.id;
                return (
                  <button
                    key={toneOption.id}
                    type="button"
                    aria-pressed={active}
                    disabled={saving}
                    onClick={() => onCustomToneChange(toneOption.id)}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-micro font-medium transition-colors ${
                      active
                        ? 'border-brand bg-brand-subtle text-fg-brand'
                        : 'border-secondary bg-sunken text-fg-secondary hover:bg-hover'
                    }`}
                  >
                    <span className={`size-2.5 rounded-full ${TONE_DOT_CLASS[toneOption.id]}`} />
                    {toneOption.label}
                  </button>
                );
              })}
            </div>
          </div>

          {customColumns.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-secondary pt-2.5">
              <span className="text-micro font-semibold text-fg-tertiary">
                ستون‌های اضافه‌شده ({toPersianDigits(customColumns.length)})
              </span>
              <ul className="flex flex-col gap-1.5">
                {customColumns.map((column, index) => {
                  const tone = column.tone ?? 'gray';
                  return (
                    <li
                      key={`${column.title}-${index}`}
                      className="flex items-center gap-2 rounded-lg border border-secondary bg-sunken px-2.5 py-1.5"
                    >
                      <span className={`size-2.5 shrink-0 rounded-full ${TONE_DOT_CLASS[tone]}`} />
                      <input
                        type="text"
                        aria-label={`ویرایش نام ستون ${column.title}`}
                        defaultValue={column.title}
                        maxLength={MAX_COLUMN_TITLE_LENGTH}
                        disabled={saving}
                        onBlur={(event) => {
                          if (event.target.value !== column.title) {
                            onRenameCustomColumn(index, event.target.value);
                          }
                        }}
                        className="min-w-0 flex-1 bg-transparent text-body-sm text-fg-primary focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label={`حذف ستون ${column.title}`}
                        disabled={saving}
                        onClick={() => onRemoveCustomColumn(index)}
                        className="flex size-8 shrink-0 items-center justify-center rounded-md text-fg-tertiary transition-colors hover:bg-status-blocked-subtle hover:text-status-blocked"
                      >
                        <CloseIcon size={14} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
