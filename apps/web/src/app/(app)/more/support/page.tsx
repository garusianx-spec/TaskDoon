import { AppShell } from '@/components/layout/AppShell';
import { SectionBackLink } from '@/components/layout/NavigationList';
import { SupportTicketPanel } from '@/features/support/SupportTicketPanel';
import { workspaceRoutes } from '@/lib/workspace-navigation';

export default function SupportPage() {
  return (
    <AppShell>
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        <div className="mx-auto max-w-3xl space-y-3 px-4 py-5 sm:px-6 sm:py-6">
          <SectionBackLink href={workspaceRoutes.more}>بیشتر</SectionBackLink>
          <SupportTicketPanel />
        </div>
      </div>
    </AppShell>
  );
}
