import type { Metadata } from 'next';
import { TEAM_PACKAGE_CYCLES, TEAM_PACKAGE_SEATS } from '@taskin/contracts';
import { WorkspaceBillingScreen } from '@/features/billing/WorkspaceBillingScreen';

interface BillingPageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ searchParams }: BillingPageProps): Promise<Metadata> {
  const { transactionId } = await searchParams;
  return {
    title: typeof transactionId === 'string' ? 'نتیجه پرداخت' : 'خرید بسته',
    robots: { index: false, follow: false },
  };
}

export default async function WorkspaceBillingPage({ searchParams }: BillingPageProps) {
  const { workspaceId, transactionId, seats, cycle } = await searchParams;
  const initialSeats = TEAM_PACKAGE_SEATS.find((value) => String(value) === seats) ?? 10;
  const initialCycle = TEAM_PACKAGE_CYCLES.find((value) => value === cycle) ?? 'monthly';
  return (
    <WorkspaceBillingScreen
      initialSeats={initialSeats}
      initialCycle={initialCycle}
      workspaceId={typeof workspaceId === 'string' ? workspaceId : undefined}
      transactionId={typeof transactionId === 'string' ? transactionId : undefined}
    />
  );
}
