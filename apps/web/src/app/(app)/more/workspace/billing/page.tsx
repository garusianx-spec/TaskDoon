import type { Metadata } from 'next';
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
  const { workspaceId, transactionId } = await searchParams;
  return (
    <WorkspaceBillingScreen
      workspaceId={typeof workspaceId === 'string' ? workspaceId : undefined}
      transactionId={typeof transactionId === 'string' ? transactionId : undefined}
    />
  );
}
