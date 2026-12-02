import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import MainContent from '@/components/layout/MainContent';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { Button } from '@/components/ui/button';
import type { PaymentRecord } from '@/lib/commerce/payment-records';
import type { LearningStart } from '@/lib/commerce/payment-return';
import PaymentRecordDetails from './PaymentRecordDetails';
import PrintReceiptButton from './PrintReceiptButton';

export default function TransactionReceipt({ record, start }: { record: PaymentRecord; start?: LearningStart | null }) {
  // When the record card already offers "ไปการเรียนของฉัน", a second link to the same page is noise.
  const cardLinksDashboard = record.presentation.recovery.href === '/dashboard';
  const canPrintReceipt = record.presentation.payment.state === 'completed-ready';

  return <>
    <div className="print:hidden"><Navbar /></div>
    <MainContent className="min-h-screen bg-muted py-10 sm:py-14 print:min-h-0 print:bg-background print:py-6">
      <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 sm:px-6 print:gap-5">
        <div className="hidden border-b border-border pb-4 print:block">
          <p className="font-heading text-lg font-semibold text-foreground">MilerDev</p>
          <p className="text-sm text-muted-foreground">หลักฐานการชำระเงิน (ไม่ใช่ใบกำกับภาษี)</p>
        </div>
        <header>
          <h1 className="break-words text-3xl font-bold sm:text-4xl print:text-2xl">{record.presentation.payment.heading}</h1>
          {/* Paid with access ready: the way into the course comes first, before the payment details. */}
          {start ? <>
            {record.presentation.target.title ? <p className="mt-2 break-words text-muted-foreground">{record.presentation.target.title} อยู่ในการเรียนของฉันแล้ว</p> : null}
            <Button asChild size="lg" className="mt-5 h-auto min-h-12 whitespace-normal print:hidden"><Link href={start.href}>{start.label}<ArrowRight data-icon="inline-end" aria-hidden="true" /></Link></Button>
          </> : null}
        </header>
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
