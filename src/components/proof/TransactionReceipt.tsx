import Link from 'next/link';
import type { AppSession as Session } from '@/lib/auth/types';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import MainContent from '@/components/layout/MainContent';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { Button } from '@/components/ui/button';
import type { PaymentRecord } from '@/lib/commerce/payment-records';
import type { LearningStart } from '@/lib/commerce/payment-return';
import PaymentRecordDetails from './PaymentRecordDetails';
import PrintReceiptButton from './PrintReceiptButton';
import ReceiptAutoRefresh from './ReceiptAutoRefresh';

export default function TransactionReceipt({
  record,
  start,
  initialSession,
}: {
  record: PaymentRecord;
  start?: LearningStart | null;
  initialSession?: Session | null;
}) {
  // When the record card already offers "ไปการเรียนของฉัน", a second link to the same page is noise.
  const cardLinksDashboard = record.presentation.recovery.href === '/dashboard';
  const canPrintReceipt = record.presentation.payment.state === 'completed-ready';

  return <>
    <div className="print:hidden"><Navbar initialSession={initialSession} /></div>
    <MainContent className="min-h-screen bg-muted py-10 sm:py-14 print:min-h-0 print:bg-background print:py-6">
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 sm:gap-8 sm:px-6 print:gap-5">
        <div className="print:hidden">
          <Link
            href="/dashboard/payments"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
            กลับไปประวัติการชำระเงิน
          </Link>
        </div>
        <div className="hidden border-b border-border pb-4 print:block">
          <p className="font-heading text-lg font-semibold text-foreground">MilerDev</p>
          <p className="text-sm text-muted-foreground">หลักฐานการชำระเงิน (ไม่ใช่ใบกำกับภาษี)</p>
        </div>
        <header>
          <h1 className="break-words text-h1 font-semibold print:text-h2">{record.presentation.payment.heading}</h1>
          {/* Paid with access ready: the way into the course comes first, before the payment details. */}
          {start ? <>
            {record.presentation.target.title ? <p className="mt-2 break-words text-muted-foreground">{record.presentation.target.title} อยู่ในการเรียนของฉันแล้ว</p> : null}
            <Button asChild size="lg" className="mt-5 h-auto min-h-12 whitespace-normal print:hidden"><Link href={start.href}>{start.label}<ArrowRight data-icon="inline-end" aria-hidden="true" /></Link></Button>
          </> : null}
        </header>
        {/* Waiting changes nothing while the buyer still has a slip to send. */}
        {record.canSubmitSlip ? null : <ReceiptAutoRefresh state={record.presentation.payment.state} />}
        <PaymentRecordDetails record={record} />
        <nav aria-label="ติดตามรายการและสิทธิ์เรียน" className="flex flex-wrap gap-3 print:hidden">
          {canPrintReceipt ? <PrintReceiptButton /> : null}
          <Button asChild variant="outline" className="h-auto min-h-11 whitespace-normal"><Link href="/dashboard/payments">ประวัติการชำระเงินทั้งหมด</Link></Button>
          {cardLinksDashboard ? null : <Button asChild variant="outline" className="h-auto min-h-11 whitespace-normal"><Link href="/dashboard">การเรียนของฉัน</Link></Button>}
        </nav>
      </div>
    </MainContent>
    <div className="print:hidden"><Footer /></div>
  </>;
}
