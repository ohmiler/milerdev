'use client';

import { CircleAlert, ExternalLink, RefreshCw, Search, WalletCards } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import AdminReconciliationPanel, {
  type ReconciliationSummary,
} from '@/components/admin/AdminReconciliationPanel';
import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  AdminMetricCard,
  adminStackedTableClass,
  AdminPageHeader,
  AdminPendingLabel,
  AdminSection,
  AdminStatusBadge,
} from '@/components/admin/ui/AdminOperations';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { showToast } from '@/components/ui/Toast';
import {
  ADMIN_PAYMENT_STATUS_MAP,
  getAdminPaymentStatusPresentation,
} from '@/lib/admin/payment-status';
import { loadErrorMessage, useLoad } from '@/lib/hooks/use-load';
import { toSafeHttpsUrl } from '@/lib/url';

interface Payment {
  id: string;
  amount: string;
  currency: string;
  method: 'stripe' | 'promptpay' | 'bank_transfer';
  status: 'pending' | 'completed' | 'failed' | 'refunded' | 'verifying';
  stripePaymentId: string | null;
  slipUrl: string | null;
  createdAt: string;
  userId: string | null;
  courseId: string | null;
  bundleId: string | null;
  userName: string | null;
  userEmail: string | null;
  courseTitle: string | null;
  bundleTitle: string | null;
  itemTitle: string | null;
}

interface Stats {
  total: number;
  pending: number;
  completed: number;
  failed: number;
  refunded: number;
  totalRevenue: number;
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

type PaymentTab = 'all' | 'reconciliation';
type StatusIntent = { payment: Payment; newStatus: Payment['status'] } | null;

const statusText: Record<Payment['status'], string> = {
  pending: ADMIN_PAYMENT_STATUS_MAP.pending.label,
  completed: ADMIN_PAYMENT_STATUS_MAP.completed.label,
  failed: ADMIN_PAYMENT_STATUS_MAP.failed.label,
  refunded: ADMIN_PAYMENT_STATUS_MAP.refunded.label,
  verifying: ADMIN_PAYMENT_STATUS_MAP.verifying.label,
};

// The manual transitions an admin may start from each row; the server still enforces its own rules.
function getPaymentStatusOptions(payment: Pick<Payment, 'status' | 'method'>) {
  const options: Array<{ value: Payment['status']; label: string }> = [];
  if (payment.status === 'completed') options.push({ value: 'refunded', label: 'คืนเงิน' });
  if (payment.status !== 'completed' && payment.status !== 'refunded' && payment.method !== 'stripe') options.push({ value: 'completed', label: 'สำเร็จ' });
  if (payment.status === 'pending' || payment.status === 'verifying') options.push({ value: 'failed', label: 'ล้มเหลว' });
  return options;
}

// Open PromptPay cases live in the reconciliation tab; link straight to the case.
function getReconciliationHref(payment: Pick<Payment, 'id' | 'status' | 'method'>) {
  if (payment.method !== 'promptpay' || !['pending', 'verifying', 'failed'].includes(payment.status)) return null;
  return `/admin/payments?tab=reconciliation&status=${payment.status}&q=${encodeURIComponent(payment.id)}`;
}

const methodText: Record<Payment['method'], string> = {
  stripe: 'Stripe',
  promptpay: 'PromptPay',
  bank_transfer: 'โอนเงิน',
};

const RECONCILIATION_SUMMARY_URL = '/api/admin/reconciliation?status=verifying&days=all&page=1';

async function readJsonSafe(response: Response) {
  const readable = typeof response.clone === 'function' ? response.clone() : response;
  return readable.json();
}

export default function AdminPaymentsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedTab: PaymentTab = searchParams.get('tab') === 'reconciliation' ? 'reconciliation' : 'all';
  const [activeTab, setActiveTab] = useState<PaymentTab>(requestedTab);
  const [urlTabSync, setUrlTabSync] = useState<PaymentTab>(requestedTab);
  const [reconciliationSummary, setReconciliationSummary] = useState<ReconciliationSummary | null>(null);

  if (requestedTab !== urlTabSync) {
    setUrlTabSync(requestedTab);
    setActiveTab(requestedTab);
  }

  const [payments, setPayments] = useState<Payment[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState<string | null>(null);
  const [statusIntent, setStatusIntent] = useState<StatusIntent>(null);
  const [statusReason, setStatusReason] = useState('');
  const [statusTransRef, setStatusTransRef] = useState('');
  const [statusError, setStatusError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [search, setSearch] = useState('');
  const [searchDebounce, setSearchDebounce] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setSearchDebounce(search), 400);
    return () => clearTimeout(timer);
  }, [search]);

  const paymentsUrl = `/api/admin/payments?${new URLSearchParams({
    page: currentPage.toString(),
    status: statusFilter,
    method: methodFilter,
    ...(searchDebounce && { search: searchDebounce }),
  })}`;
  const { loading, error, reload: reloadPayments } = useLoad(
    activeTab === 'all' ? paymentsUrl : null,
    async (signal) => {
      const response = await fetch(paymentsUrl, { signal });
      const data = await readJsonSafe(response).catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'ไม่สามารถโหลดรายการชำระเงินได้');
      setPayments(data.payments || []);
      setStats(data.stats || null);
      setPagination(data.pagination || null);
    },
  );
  const { reload: reloadReconciliationSummary } = useLoad(
    activeTab === 'all' ? RECONCILIATION_SUMMARY_URL : null,
    async (signal) => {
      const response = await fetch(RECONCILIATION_SUMMARY_URL, { signal });
      if (!response.ok) return;
      const data = await readJsonSafe(response).catch(() => null);
      if (
        data?.summary &&
        typeof data.summary.verifying === 'number' &&
        typeof data.summary.failed === 'number' &&
        typeof data.summary.pending === 'number'
      ) {
        setReconciliationSummary(data.summary as ReconciliationSummary);
      }
    },
  );
  const loadError = loadErrorMessage(error, 'ไม่สามารถโหลดรายการชำระเงินได้');
  // After a failed refresh the rows on screen may be out of date, so status changes stay locked until reload succeeds.
  const showingStaleRows = Boolean(loadError) && payments.length > 0;

  const handleTabChange = (value: string) => {
    const nextTab: PaymentTab = value === 'reconciliation' ? 'reconciliation' : 'all';
    setActiveTab(nextTab);
    setUrlTabSync(nextTab);
    router.replace(nextTab === 'reconciliation' ? '/admin/payments?tab=reconciliation' : '/admin/payments', { scroll: false });
  };

  const showTransRefField = statusIntent?.newStatus === 'completed'
    && (statusIntent.payment.method === 'promptpay' || statusIntent.payment.method === 'bank_transfer');

  const openStatusDialog = (payment: Payment, newStatus: Payment['status']) => {
    if (showingStaleRows || newStatus === payment.status) return;
    setStatusReason('');
    setStatusTransRef('');
    setStatusError('');
    setStatusIntent({ payment, newStatus });
  };

  const closeStatusDialog = () => {
    setStatusIntent(null);
    setStatusReason('');
    setStatusTransRef('');
    setStatusError('');
  };

  const handleStatusChange = async () => {
    if (!statusIntent) return;
    const reason = statusReason.trim();
    if (reason.length < 5) {
      setStatusError('เหตุผลต้องมีอย่างน้อย 5 ตัวอักษร');
      return;
    }
    const trimmedTransRef = showTransRefField ? statusTransRef.trim() : '';
    if (trimmedTransRef.length > 255) {
      setStatusError('เลขอ้างอิงสลิปต้องยาวไม่เกิน 255 ตัวอักษร');
      return;
    }

    setUpdatingStatus(statusIntent.payment.id);
    setStatusError('');
    try {
      const response = await fetch(`/api/admin/payments/${statusIntent.payment.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: statusIntent.newStatus,
          reason,
          ...(trimmedTransRef ? { promptpayTransRef: trimmedTransRef } : {}),
        }),
      });
      const data = await readJsonSafe(response).catch(() => ({}));
      if (!response.ok) {
        const message = data.error === 'DUPLICATE_SLIP_REFERENCE'
          ? 'เลขอ้างอิงสลิปนี้ถูกใช้งานในรายการชำระเงินอื่นแล้ว'
          : data.error || 'เปลี่ยนสถานะไม่สำเร็จ';
        throw new Error(message);
      }
      showToast(`เปลี่ยนสถานะเป็น “${statusText[statusIntent.newStatus]}” สำเร็จ`, 'success');
      closeStatusDialog();
      await Promise.all([reloadPayments(), reloadReconciliationSummary()]);
    } catch (caughtError) {
      setStatusError(caughtError instanceof Error ? caughtError.message : 'เปลี่ยนสถานะไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setUpdatingStatus(null);
    }
  };

  const formatDate = (dateString: string) => new Date(dateString).toLocaleDateString('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const formatCurrency = (amount: string | number) => new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' }).format(parseFloat(String(amount)));
  const statusTone = (status: Payment['status']) => getAdminPaymentStatusPresentation(status).tone;

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-6">
      <AdminPageHeader
        eyebrow="การเงิน"
        title="การชำระเงินและตรวจสลิป"
        description="ดูรายการชำระเงินทั้งหมด ตรวจสลิป PromptPay ที่รออนุมัติ และเปลี่ยนสถานะธุรกรรมพร้อมบันทึกเหตุผลในที่เดียว"
        meta="การยืนยันรายการอาจส่งผลต่อสิทธิ์เข้าเรียน โปรดตรวจข้อมูลก่อนดำเนินการ"
      />

      <Tabs value={activeTab} onValueChange={handleTabChange} className="gap-6">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="all">รายการทั้งหมด</TabsTrigger>
          <TabsTrigger value="reconciliation" className="gap-2">
            <span>รอตรวจสลิป</span>
            {reconciliationSummary && reconciliationSummary.verifying > 0 ? (
              <Badge variant="secondary" className="tabular-nums">
                {reconciliationSummary.verifying.toLocaleString('th-TH')}
              </Badge>
            ) : null}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="grid gap-6">
          {stats ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
              <AdminMetricCard label="ธุรกรรมทั้งหมด" value={stats.total.toLocaleString('th-TH')} detail="รายการที่อยู่ในระบบ" />
              <AdminMetricCard label="สำเร็จแล้ว" value={stats.completed.toLocaleString('th-TH')} tone="success" detail="ปิดยอดและมอบสิทธิ์แล้ว" />
              <AdminMetricCard label="รอดำเนินการ" value={stats.pending.toLocaleString('th-TH')} tone="warning" detail="ควรติดตามเพื่อปิดงาน" />
              <AdminMetricCard label="รายได้รวม" value={formatCurrency(stats.totalRevenue)} tone="info" detail="จากธุรกรรมสำเร็จ" />
            </div>
          ) : null}

          <AdminSection title="ค้นหาและกรอง" description="ค้นหาจากชื่อ อีเมล ชื่อคอร์ส หรือชื่อชุดคอร์ส">
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_12rem_12rem]">
              <InputGroup><InputGroupAddon><Search aria-hidden /></InputGroupAddon><InputGroupInput value={search} onChange={(event) => { setSearch(event.target.value); setCurrentPage(1); }} placeholder="ชื่อ อีเมล คอร์ส หรือชุดคอร์ส" aria-label="ค้นหารายการชำระเงิน" /></InputGroup>
              <NativeSelect className="w-full" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setCurrentPage(1); }} aria-label="กรองสถานะ">
                <NativeSelectOption value="all">ทุกสถานะ</NativeSelectOption>
                {(Object.keys(statusText) as Payment['status'][]).map((status) => <NativeSelectOption key={status} value={status}>{statusText[status]}</NativeSelectOption>)}
              </NativeSelect>
              <NativeSelect className="w-full" value={methodFilter} onChange={(event) => { setMethodFilter(event.target.value); setCurrentPage(1); }} aria-label="กรองช่องทางชำระเงิน">
                <NativeSelectOption value="all">ทุกช่องทาง</NativeSelectOption>
                {(Object.keys(methodText) as Payment['method'][]).map((method) => <NativeSelectOption key={method} value={method}>{methodText[method]}</NativeSelectOption>)}
              </NativeSelect>
            </div>
          </AdminSection>

          {loadError ? (
            <AdminErrorState
              title={showingStaleRows ? 'รีเฟรชไม่สำเร็จ ข้อมูลด้านล่างอาจไม่เป็นปัจจุบัน' : undefined}
              description={showingStaleRows ? `${loadError} · การเปลี่ยนสถานะถูกปิดไว้จนกว่าจะโหลดข้อมูลสำเร็จ` : loadError}
              action={<Button variant="outline" onClick={() => void reloadPayments()}>ลองใหม่</Button>}
            />
          ) : null}

          <AdminSection
            title="สมุดรายการชำระเงิน"
            description={`${(pagination?.total ?? payments.length).toLocaleString('th-TH')} รายการ`}
            actions={
              <Button variant="outline" size="sm" disabled={loading} onClick={() => void reloadPayments()}>
                <RefreshCw data-icon="inline-start" className={loading ? 'animate-spin motion-reduce:animate-none' : undefined} aria-hidden />
                รีเฟรช
              </Button>
            }
          >
            {loading && payments.length === 0 ? (
              <AdminLoadingState title="กำลังโหลดรายการชำระเงิน" />
            ) : payments.length === 0 && loadError ? null : payments.length === 0 ? (
              <AdminEmptyState icon={<WalletCards aria-hidden />} title="ไม่พบรายการชำระเงิน" description="ลองเปลี่ยนคำค้นหา สถานะ หรือช่องทางชำระเงิน" />
            ) : (
              <>
                <Table className={adminStackedTableClass}>
                  <TableHeader>
                    <TableRow>
                      <TableHead>ผู้ชำระเงิน</TableHead>
                      <TableHead>รายการ</TableHead>
                      <TableHead className="text-right">จำนวน</TableHead>
                      <TableHead>ช่องทาง</TableHead>
                      <TableHead>สถานะ</TableHead>
                      <TableHead>เวลา</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payments.map((payment) => {
                      const statusOptions = getPaymentStatusOptions(payment);
                      const reconciliationHref = getReconciliationHref(payment);
                      const safeSlipUrl = toSafeHttpsUrl(payment.slipUrl);
                      return (
                        <TableRow key={payment.id}>
                          <TableCell className="whitespace-normal max-md:col-span-2">
                            {payment.userId ? <Link href={`/admin/users/${payment.userId}`} className="font-semibold text-link hover:underline">{payment.userName || 'ไม่ระบุชื่อ'}</Link> : <div className="font-semibold">{payment.userName || 'ไม่ระบุชื่อ'}</div>}
                            <div className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">{payment.userEmail || '-'}</div>
                          </TableCell>
                          <TableCell className="max-md:col-span-2" data-label="รายการ">
                            <div className="line-clamp-2 max-w-72 font-medium whitespace-normal [overflow-wrap:anywhere] max-md:max-w-none">{payment.bundleTitle || payment.courseTitle || payment.itemTitle || '-'}</div>
                            {payment.slipUrl ? safeSlipUrl ? (
                              <a href={safeSlipUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-link hover:underline">ดูหลักฐาน <ExternalLink className="size-3" aria-hidden /></a>
                            ) : <div className="mt-1 line-clamp-1 max-w-72 font-mono text-xs text-muted-foreground whitespace-normal [overflow-wrap:anywhere]" title={payment.slipUrl}>Ref: {payment.slipUrl}</div> : null}
                          </TableCell>
                          <TableCell className="text-right font-semibold tabular-nums" data-label="จำนวน">{formatCurrency(payment.amount)}</TableCell>
                          <TableCell data-label="ช่องทาง"><AdminStatusBadge>{methodText[payment.method]}</AdminStatusBadge></TableCell>
                          <TableCell className="max-md:col-span-2" data-label="สถานะ">
                            {/* Stacked so the column stays narrow; the select appears only when a transition exists. */}
                            <div className="flex flex-col items-start gap-1.5">
                              <AdminStatusBadge tone={statusTone(payment.status)}>{statusText[payment.status]}</AdminStatusBadge>
                              {statusOptions.length ? (
                                <NativeSelect
                                  size="sm"
                                  className="min-w-36"
                                  value={payment.status}
                                  disabled={showingStaleRows || updatingStatus === payment.id}
                                  onChange={(event) => openStatusDialog(payment, event.target.value as Payment['status'])}
                                  aria-label={`เปลี่ยนสถานะธุรกรรม ${payment.id}`}
                                >
                                  <NativeSelectOption value={payment.status}>เปลี่ยนสถานะ</NativeSelectOption>
                                  {statusOptions.map((option) => <NativeSelectOption key={option.value} value={option.value}>{option.label}</NativeSelectOption>)}
                                </NativeSelect>
                              ) : null}
                              {reconciliationHref ? (
                                <Link href={reconciliationHref} className="text-xs font-medium text-link hover:underline">เปิดในคิวกระทบยอด</Link>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs leading-5 text-muted-foreground" data-label="เวลา">{formatDate(payment.createdAt)}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
                {pagination && pagination.totalPages > 1 ? (
                  <div className="mt-4 flex flex-col items-center justify-between gap-3 border-t pt-4 sm:flex-row">
                    <div className="text-sm text-muted-foreground">หน้า {currentPage.toLocaleString('th-TH')} จาก {pagination.totalPages.toLocaleString('th-TH')}</div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" disabled={currentPage === 1} onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}>ก่อนหน้า</Button>
                      <Button variant="outline" size="sm" disabled={currentPage === pagination.totalPages} onClick={() => setCurrentPage((page) => Math.min(pagination.totalPages, page + 1))}>ถัดไป</Button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </AdminSection>
        </TabsContent>

        <TabsContent value="reconciliation">
          {activeTab === 'reconciliation' ? (
            <AdminReconciliationPanel onSummaryChange={setReconciliationSummary} />
          ) : null}
        </TabsContent>
      </Tabs>

      <Dialog
        open={Boolean(statusIntent)}
        onOpenChange={(open) => {
          if (!open && !updatingStatus) {
            closeStatusDialog();
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {statusIntent?.newStatus === 'refunded' ? 'ยืนยันการเปลี่ยนสถานะเป็น “คืนเงิน”' : 'ยืนยันการเปลี่ยนสถานะ'}
            </DialogTitle>
            <DialogDescription>
              {statusIntent ? `เปลี่ยนจาก “${statusText[statusIntent.payment.status]}” เป็น “${statusText[statusIntent.newStatus]}” พร้อมบันทึกเหตุผล` : 'ระบุเหตุผลการเปลี่ยนสถานะ'}
            </DialogDescription>
          </DialogHeader>
          {statusIntent ? (
            <div className="grid gap-2.5 rounded-lg border bg-muted/40 p-3.5 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-muted-foreground">
                    {statusIntent.payment.bundleId ? 'ชุดคอร์ส' : statusIntent.payment.courseId ? 'คอร์ส' : 'รายการ'}
                  </div>
                  <div className="font-medium [overflow-wrap:anywhere]">
                    {statusIntent.payment.bundleTitle || statusIntent.payment.courseTitle || statusIntent.payment.itemTitle || 'ไม่ระบุรายการ'}
                  </div>
                </div>
                <div className="shrink-0 text-right font-semibold tabular-nums">
                  {formatCurrency(statusIntent.payment.amount)}
                </div>
              </div>
              <dl className="grid gap-1.5 border-t border-border pt-2.5 text-xs">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">ผู้ชำระเงิน</dt>
                  <dd className="text-right font-medium text-foreground [overflow-wrap:anywhere]">
                    {statusIntent.payment.userName || 'ไม่ระบุชื่อ'}
                    {statusIntent.payment.userEmail ? (
                      <span className="block font-normal text-muted-foreground">{statusIntent.payment.userEmail}</span>
                    ) : null}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">ช่องทางชำระเงิน</dt>
                  <dd className="font-medium text-foreground">{methodText[statusIntent.payment.method]}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">รหัสธุรกรรม</dt>
                  <dd className="font-mono text-muted-foreground">{statusIntent.payment.id}</dd>
                </div>
              </dl>
            </div>
          ) : null}
          {statusIntent?.newStatus === 'refunded' ? (
            <Alert variant="destructive">
              <CircleAlert aria-hidden />
              <AlertTitle>ผลกระทบของการเปลี่ยนสถานะเป็น “คืนเงิน”</AlertTitle>
              <AlertDescription>
                <ul className="mt-1 flex list-disc flex-col gap-1 pl-4">
                  <li>การเปลี่ยนสถานะเป็น “คืนเงิน” เป็นสถานะสิ้นสุด ไม่สามารถย้อนกลับหรือเปิดใช้งานรายการนี้ใหม่ได้</li>
                  <li>ระบบจะถอนสิทธิ์เข้าถึงคอร์สหรือชุดคอร์สที่ได้รับจากรายการชำระเงินนี้ (หากไม่มีรายการชำระเงินสำเร็จอื่นที่ให้สิทธิ์คอร์สเดียวกัน)</li>
                  <li>การเปลี่ยนสถานะนี้ไม่ได้คืนเงินอัตโนมัติใน Stripe หรือช่องทางรับเงินอื่น ผู้ดูแลระบบต้องดำเนินการคืนเงินด้วยตนเองใน Stripe หรือช่องทางที่เกี่ยวข้องแยกต่างหาก</li>
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}
          {statusError ? <Alert variant="destructive"><CircleAlert aria-hidden /><AlertTitle>เปลี่ยนสถานะไม่สำเร็จ</AlertTitle><AlertDescription>{statusError}</AlertDescription></Alert> : null}
          {showTransRefField ? (
            <Field data-invalid={statusTransRef.trim().length > 255}>
              <FieldLabel htmlFor="payment-status-trans-ref">
                เลขอ้างอิงสลิป / transRef (ไม่บังคับ — ช่วยป้องกันการใช้สลิปซ้ำ)
              </FieldLabel>
              <Input
                id="payment-status-trans-ref"
                value={statusTransRef}
                onChange={(event) => setStatusTransRef(event.target.value)}
                maxLength={255}
                placeholder="เช่น 0140521234567890ABCD"
              />
              <FieldDescription>
                ระบุเลขอ้างอิงจากสลิปหรือใบเสร็จธนาคารเพื่อป้องกันการใช้หลักฐานเดิมซ้ำในรายการอื่น
              </FieldDescription>
            </Field>
          ) : null}
          <Field data-invalid={Boolean(statusReason && statusReason.trim().length < 5)}>
            <FieldLabel htmlFor="payment-status-reason">เหตุผล</FieldLabel>
            <Textarea id="payment-status-reason" value={statusReason} onChange={(event) => setStatusReason(event.target.value)} rows={4} placeholder="ระบุสิ่งที่ตรวจสอบและเหตุผลของการเปลี่ยนสถานะ" />
            <FieldDescription>อย่างน้อย 5 ตัวอักษร</FieldDescription>
            {statusReason && statusReason.trim().length < 5 ? <FieldError>กรุณาระบุรายละเอียดเพิ่มเติม</FieldError> : null}
          </Field>
          <DialogFooter>
            <Button variant="outline" disabled={Boolean(updatingStatus)} onClick={closeStatusDialog}>ยกเลิก</Button>
            <Button variant={statusIntent?.newStatus === 'failed' || statusIntent?.newStatus === 'refunded' ? 'destructive' : 'default'} disabled={Boolean(updatingStatus) || statusReason.trim().length < 5} onClick={() => void handleStatusChange()}>
              {updatingStatus ? <AdminPendingLabel>กำลังเปลี่ยนสถานะ</AdminPendingLabel> : statusIntent?.newStatus === 'refunded' ? 'ยืนยันการคืนเงิน' : 'ยืนยันการเปลี่ยนสถานะ'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
