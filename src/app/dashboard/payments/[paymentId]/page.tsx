import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireMember } from '@/lib/auth/member-access';
import { loadPaymentRecord } from '@/lib/commerce/payment-records';
import { loadLearningStart } from '@/lib/commerce/payment-return';
import { readNavbarSession } from '@/lib/navbar-session';
import TransactionReceipt from '@/components/proof/TransactionReceipt';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'รายละเอียดรายการชำระเงิน', robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await params;
  const member = await requireMember(`/dashboard/payments/${encodeURIComponent(paymentId)}`);
  const [record, initialSession] = await Promise.all([
    loadPaymentRecord(member.id, paymentId),
    readNavbarSession(),
  ]);
  if (!record) notFound();
  // A PromptPay buyer lands here once the slip is accepted. As on the card return page, only a payment
  // whose access is ready leads into the course.
  const start = record.presentation.payment.state === 'completed-ready' ? await loadLearningStart(record.presentation.target) : null;
  return <TransactionReceipt record={record} start={start} initialSession={initialSession} />;
}
