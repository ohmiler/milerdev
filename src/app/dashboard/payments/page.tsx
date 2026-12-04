import type { Metadata } from 'next';
import LearnerAccountShell from '@/components/account/LearnerAccountShell';
import { requireMember } from '@/lib/auth/member-access';
import { loadPaymentRecords } from '@/lib/commerce/payment-records';
import { readNavbarSession } from '@/lib/navbar-session';
import PaymentHistory from './PaymentHistory';

export const metadata: Metadata = {
  title: 'ประวัติการชำระเงิน',
  description: 'ตรวจสอบรายการและสถานะการชำระเงินสำหรับคอร์สเรียนของคุณ',
};

export const dynamic = 'force-dynamic';

export default async function UserPaymentsPage() {
  const member = await requireMember('/dashboard/payments');
  const [initialData, initialSession] = await Promise.all([
    loadPaymentRecords(member.id),
    readNavbarSession(),
  ]);

  return (
    <LearnerAccountShell
      current="payments"
      initialSession={initialSession}
      title="ประวัติการชำระเงิน"
      description="ติดตามยอดชำระ วิธีชำระ และสถานะของทุกรายการที่เชื่อมกับบัญชีผู้เรียนของคุณ"
    >
      <PaymentHistory key={member.id} initialData={initialData} />
    </LearnerAccountShell>
  );
}
