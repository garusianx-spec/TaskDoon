'use client';

import { useRef, useState } from 'react';
import type { DepartmentId, RoleId } from '@taskin/contracts';
import { normaliseIranMobile, parseRecipient, splitRecipients } from '@taskin/text';
import { useNamespacedId } from '@/hooks/useId';
import { useResetOnOpen } from '@/hooks/useResetOnOpen';
import { directory } from '@/store/directory';
import { isProblem, newIdempotencyKey } from '@/lib/api-client';
import { problemMessage } from '@/lib/api-problem';
import { DEPARTMENTS } from '@/data/reference';
import type { InvitationDraft } from '@/store/workspace-reducer';
import type { InviteMemberModalProps } from '@/features/workspace/components/directory/InviteMemberModal';

type Recipient = InvitationDraft['recipients'][number];
type Fields = { name: string; address: string };
const emptyFields: Fields = { name: '', address: '' };
const reasons = {
  invalid_address: 'نشانی نامعتبر است.',
  already_member: 'از قبل عضو سازمان است.',
  already_invited: 'دعوت‌نامه در انتظار دارد.',
  domain_not_allowed: 'دامنه ایمیل مجاز نیست.',
};

export function useInvitationForm({
  open,
  invitations,
  departments,
  onSubmit,
}: Pick<InviteMemberModalProps, 'open' | 'invitations' | 'departments' | 'onSubmit'>) {
  const [recipients, setRecipients] = useState<readonly Recipient[]>([]);
  const [fields, setFields] = useState(emptyFields);
  const [errors, setErrors] = useState<Partial<Fields>>({});
  const [problems, setProblems] = useState<Readonly<Record<string, string>>>({});
  const [role, setRole] = useState<RoleId>('member');
  const [department, setDepartment] = useState<DepartmentId>('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const flight = useRef(false);
  const command = useRef<{ signature: string; id: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const addressRef = useRef<HTMLInputElement>(null);
  const id = useNamespacedId('invite-');

  useResetOnOpen(open, () => {
    setRecipients([]);
    setFields(emptyFields);
    setErrors({});
    setProblems({});
    setRole('member');
    const defaultName = DEPARTMENTS.find((entry) => entry.id === 'engineering')?.name;
    setDepartment(departments.find((entry) => entry.name === defaultName)?.id ?? departments[0]?.id ?? '');
    setMessage('');
    setSubmitError(null);
    command.current = null;
  });

  function change(field: keyof Fields, value: string) {
    setFields((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
  }

  function add(): readonly Recipient[] | null {
    const name = fields.name.trim();
    const raw = fields.address.trim();
    const parsed = parseRecipient(raw);
    const nextErrors: Partial<Fields> = {};
    if (!name) nextErrors.name = 'نام همکار را وارد کنید.';
    if (!raw) nextErrors.address = 'ایمیل یا شماره موبایل همکار را وارد کنید.';
    else if (splitRecipients(raw).length > 1)
      nextErrors.address = 'هر بار فقط یک ایمیل یا شماره موبایل وارد کنید.';
    else if (!parsed.ok) nextErrors.address = parsed.reason;
    else {
      const { address, channel } = parsed.recipient;
      if (recipients.some((entry) => entry.address === address))
        nextErrors.address = 'این همکار به فهرست اضافه شده است.';
      else if (
        directory
          .users()
          .some(
            (user) =>
              (channel === 'sms' ? normaliseIranMobile(user.phone) : user.email.toLowerCase()) === address,
          )
      )
        nextErrors.address = 'از قبل عضو سازمان است.';
      else if (invitations.some((entry) => entry.address === address))
        nextErrors.address = 'دعوت‌نامه در انتظار دارد.';
      else if (recipients.length >= 50) nextErrors.address = 'در هر نوبت حداکثر ۵۰ دعوت‌نامه بفرستید.';
    }
    setErrors(nextErrors);
    if (nextErrors.name || nextErrors.address || !parsed.ok) {
      (nextErrors.name ? nameRef : addressRef).current?.focus();
      return null;
    }
    const next = [...recipients, { ...parsed.recipient, name }];
    setRecipients(next);
    setFields(emptyFields);
    return next;
  }

  function addRecipient() {
    if (!flight.current && add()) nameRef.current?.focus();
  }

  function removeRecipient(address: string) {
    setRecipients((current) => current.filter((entry) => entry.address !== address));
  }

  const submit = async () => {
    if (flight.current) return;
    const hasDraft = fields.name.trim() || fields.address.trim();
    const finalList = hasDraft || recipients.length === 0 ? add() : recipients;
    if (!finalList) return;
    const draft: InvitationDraft = { recipients: finalList, role, department, message: message.trim() };
    const signature = JSON.stringify(draft);
    if (command.current?.signature !== signature) command.current = { signature, id: newIdempotencyKey() };
    flight.current = true;
    setSubmitting(true);
    setSubmitError(null);
    setProblems({});
    try {
      const result = await onSubmit(draft, command.current.id);
      if (result?.rejected.length) {
        setProblems(
          Object.fromEntries(result.rejected.map(({ address, reason }) => [address, reasons[reason]])),
        );
        setRecipients(
          finalList.filter((entry) => result.rejected.some(({ address }) => address === entry.address)),
        );
      }
    } catch (error) {
      setSubmitError(
        isProblem(error, 'VALIDATION_FAILED') &&
          error.body?.errors?.some((entry) => entry.field === 'departmentId')
          ? 'دپارتمان انتخاب‌شده معتبر نیست. دپارتمان دیگری انتخاب کنید و دوباره تلاش کنید.'
          : problemMessage(error, 'دعوت‌نامه ثبت نشد. انتخاب‌ها را بررسی و دوباره تلاش کنید.'),
      );
    } finally {
      flight.current = false;
      setSubmitting(false);
    }
  };

  return {
    recipients,
    fields,
    errors,
    problems,
    change,
    addRecipient,
    removeRecipient,
    role,
    setRole,
    department,
    setDepartment,
    message,
    setMessage,
    nameRef,
    addressRef,
    id,
    submit,
    submitting,
    submitError,
  };
}
