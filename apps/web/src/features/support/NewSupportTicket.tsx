'use client';

import { useId, useRef, useState } from 'react';
import {
  SUPPORT_ATTACHMENT_MAX_BYTES,
  SUPPORT_ATTACHMENT_TYPES,
  type SupportAttachmentBody,
  type SupportCategory,
  type SupportPriority,
  type SupportTicket,
} from '@taskin/contracts';
import { PaperclipIcon } from '@/components/icons';
import { Button, Input, Modal, Select, Textarea } from '@/components/ui';
import { problemMessage } from '@/lib/api-problem';
import { isProblem, newIdempotencyKey } from '@/lib/api-client';
import { categoryOptions, priorityOptions } from './SupportLabels';
import { supportApi } from './support-api';

async function encode(file: File): Promise<SupportAttachmentBody> {
  const mediaType = SUPPORT_ATTACHMENT_TYPES.find((type) => type === file.type);
  if (!mediaType || file.size > SUPPORT_ATTACHMENT_MAX_BYTES || file.size === 0)
    throw new Error('عکس PNG، JPEG، WebP یا PDF تا ۵۱۲ کیلوبایت انتخاب کنید.');
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('خواندن فایل ممکن نشد.'));
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.readAsDataURL(file);
  });
  return { filename: file.name, mediaType, data };
}

export function NewSupportTicket({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (ticket: SupportTicket) => void;
}) {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState<SupportCategory>('technical');
  const [priority, setPriority] = useState<SupportPriority>('normal');
  const [file, setFile] = useState<File>();
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState<string>();
  const [fileError, setFileError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const formId = useId();
  const fileId = `${formId}-attachment`;
  const fileInput = useRef<HTMLInputElement>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const command = useRef<{ body: string; key: string } | undefined>(undefined);

  async function submit() {
    if (saving || fileError) return;
    const title = subject.trim();
    const text = message.trim();
    setInvalid(true);
    if (!title || !text) {
      (title ? messageRef : subjectRef).current?.focus();
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      const attachment = file ? await encode(file) : undefined;
      const body = {
        subject: title,
        message: text,
        category,
        priority,
        ...(attachment ? { attachment } : {}),
      };
      const signature = JSON.stringify(body);
      if (command.current?.body !== signature)
        command.current = { body: signature, key: newIdempotencyKey() };
      onCreated(await supportApi.create(body, command.current.key));
    } catch (reason) {
      if (
        isProblem(reason, 'VALIDATION_FAILED') &&
        reason.body?.errors?.some(({ field }) => field.startsWith('attachment'))
      ) {
        setFileError('پیوست پذیرفته نشد. یک فایل تصویری یا PDF معتبر انتخاب کنید.');
      } else setError(problemMessage(reason, 'ثبت تیکت ممکن نشد. دوباره تلاش کنید.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!saving) onClose();
      }}
      title="ثبت تیکت جدید"
      size="md"
      footer={
        <>
          <Button variant="secondary" className="min-h-11" onClick={onClose} disabled={saving}>
            انصراف
          </Button>
          <Button type="submit" form={formId} className="min-h-11" loading={saving}>
            ثبت تیکت
          </Button>
        </>
      }
    >
      <form
        noValidate
        id={formId}
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Input
          ref={subjectRef}
          label="موضوع"
          data-autofocus
          required
          disabled={saving}
          maxLength={140}
          className="min-h-11"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          error={invalid && !subject.trim() ? 'موضوع تیکت را وارد کنید.' : undefined}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="دسته‌بندی"
            hideLabel={false}
            disabled={saving}
            value={category}
            options={categoryOptions}
            onValueChange={setCategory}
            className="[&_button]:min-h-11"
          />
          <Select
            label="اولویت"
            hideLabel={false}
            disabled={saving}
            value={priority}
            options={priorityOptions}
            onValueChange={setPriority}
            className="[&_button]:min-h-11"
          />
        </div>
        <Textarea
          ref={messageRef}
          label="توضیحات"
          required
          disabled={saving}
          rows={5}
          maxLength={4000}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          error={invalid && !message.trim() ? 'توضیحات تیکت را وارد کنید.' : undefined}
        />
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-body-sm font-medium text-fg-secondary">پیوست (اختیاری)</p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInput}
              id={fileId}
              type="file"
              disabled={saving}
              accept={SUPPORT_ATTACHMENT_TYPES.join(',')}
              aria-invalid={Boolean(fileError)}
              aria-describedby={fileError ? `${fileId}-hint ${fileId}-error` : `${fileId}-hint`}
              className="peer sr-only"
              onChange={(event) => {
                const selected = event.target.files?.[0];
                setFile(selected);
                setFileError(
                  selected &&
                    (!SUPPORT_ATTACHMENT_TYPES.some((type) => type === selected.type) ||
                      selected.size > SUPPORT_ATTACHMENT_MAX_BYTES ||
                      !selected.size)
                    ? 'عکس PNG، JPEG، WebP یا PDF تا ۵۱۲ کیلوبایت انتخاب کنید.'
                    : undefined,
                );
              }}
            />
            <label
              htmlFor={fileId}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-primary px-3 text-body-sm font-medium text-fg-primary hover:bg-hover peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-disabled:pointer-events-none peer-disabled:opacity-60"
            >
              <PaperclipIcon size={16} aria-hidden="true" />
              انتخاب پیوست
            </label>
            {file && (
              <Button
                variant="ghost"
                className="min-h-11"
                disabled={saving}
                onClick={() => {
                  if (fileInput.current) fileInput.current.value = '';
                  setFile(undefined);
                  setFileError(undefined);
                  fileInput.current?.focus();
                }}
              >
                حذف پیوست
              </Button>
            )}
          </div>
          {file && (
            <bdi dir="auto" className="break-all text-caption text-fg-primary">
              {file.name}
            </bdi>
          )}
          <p id={`${fileId}-hint`} className="text-caption text-fg-secondary">
            یک عکس یا PDF تا ۵۱۲ کیلوبایت
          </p>
          {fileError && (
            <p id={`${fileId}-error`} role="alert" className="text-caption text-status-blocked">
              {fileError}
            </p>
          )}
        </div>
        {error && (
          <p role="alert" className="text-body-sm text-status-blocked">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
