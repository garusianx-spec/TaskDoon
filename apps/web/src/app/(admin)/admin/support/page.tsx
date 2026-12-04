'use client';

import { EmptyState } from '@/features/admin/components/AdminUi';
import { useAdmin, useAdminMe } from '@/features/admin/hooks/AdminSession';
import { SupportTicketPanel } from '@/features/support/SupportTicketPanel';

export default function AdminSupportPage() {
  const { call } = useAdmin();
  const { role } = useAdminMe();
  if (role !== 'ADMIN' && role !== 'SUPER_ADMIN')
    return <EmptyState title="دسترسی به تیکت‌های پشتیبانی محدود است." />;
  return <SupportTicketPanel staff call={call} />;
}
