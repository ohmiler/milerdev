'use client';

import { CheckCircle2, ChevronLeft, ChevronRight, RefreshCw, Search, ShieldAlert, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';

import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  AdminMetricCard,
  AdminPendingLabel,
  AdminSection,
  AdminStatusBadge,
  adminStackedTableClass,
} from '@/components/admin/ui/AdminOperations';
import ReconciliationCaseDetails, {
  describeCaseBlock,
  type ReconciliationCase,
  type ReconciliationCaseState,
} from '@/components/admin/ReconciliationCaseDetails';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { describeSlipRefusal } from '@/lib/admin/slip-refusal';
import { formatTHBExact, formatThaiShortDateTime } from '@/lib/format';
import { loadErrorMessage, useLoad } from '@/lib/hooks/use-load';

interface PaymentRecord {
  id: string;
  userId: string | null;
  courseId: string | null;
  bundleId: string | null;
  amount: string;
  currency: string;
  method: string;
  status: string;
  itemTitle: string | null;
  slipUrl: string | null;
  retryCount: number | null;
  lastRetryAt: string | null;
  createdAt: string;
  userName: string | null;
  userEmail: string | null;
  courseTitle: string | null;
  bundleTitle: string | null;
  lastSlipRefusal?: { reason: string; at: string | null } | null;
}

export interface ReconciliationSummary {
  verifying: number;
  failed: number;
  pending: number;
  slipRefused?: number;
}

interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

type StatusFilter = 'verifying' | 'slip_refused' | 'failed' | 'pending';
type DaysFilter = number | 'all';
type ActionIntent =
  | { type: 'single'; payment: PaymentRecord; action: 'approve' | 'reject' }
  | { type: 'bulk' }
  | null;

// Must match the max length of paymentIds in the bulk reconciliation API schema.
const MAX_BULK_SELECTION = 50;
const DAY_OPTIONS: DaysFilter[] = [7, 14, 30, 60, 90, 'all'];
const NO_SELECTION: ReadonlySet<string> = new Set();

const statusLabels: Record<StatusFilter, string> = {
  verifying: 'รอตรวจสอบ',
  slip_refused: 'สลิปไม่ผ่าน',
  failed: 'ล้มเหลว',
  pending: 'รอดำเนินการ',
};

function countFor(summary: ReconciliationSummary, status: StatusFilter) {
  return status === 'slip_refused' ? summary.slipRefused ?? 0 : summary[status];
}

function isStatusFilter(value: string | null): value is StatusFilter {
  return value !== null && Object.hasOwn(statusLabels, value);
}

export default function AdminReconciliationPanel({
  onSummaryChange,
}: {
  onSummaryChange?: (summary: ReconciliationSummary) => void;
}) {
  // Dashboard and payments links open a specific status or case, e.g.
  // /admin/payments?tab=reconciliation&status=failed&q=<payment id>.
  const searchParams = useSearchParams();
  const requestedStatus = searchParams.get('status');
  const requestedQuery = (searchParams.get('q') ?? '').trim().slice(0, 100);
  const initialStatus: StatusFilter = isStatusFilter(requestedStatus) ? requestedStatus : 'verifying';
  const [urlSyncKey, setUrlSyncKey] = useState(`${initialStatus}::${requestedQuery}`);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [summary, setSummary] = useState<ReconciliationSummary>({ verifying: 0, failed: 0, pending: 0 });
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialStatus);
  const [daysBack, setDaysBack] = useState<DaysFilter>('all');
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState(requestedQuery);
  const [searchTerm, setSearchTerm] = useState(requestedQuery);
  // The API page size equals the bulk cap, so selecting all means selecting the whole page.
  const [pagination, setPagination] = useState<Pagination>({ page: 1, pageSize: MAX_BULK_SELECTION, total: 0, totalPages: 1 });
  const [actionLoading, setActionLoading] = useState(false);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [actionIntent, setActionIntent] = useState<ActionIntent>(null);
  const [reason, setReason] = useState('');
  const [actionError, setActionError] = useState('');
  const [caseFacts, setCaseFacts] = useState<ReconciliationCase | null>(null);
  // Filter whose rows are currently in `payments`; lets a failed reload keep rows only for the same filter.
  const loadedKeyRef = useRef<string | null>(null);

  const nextUrlSyncKey = `${initialStatus}::${requestedQuery}`;
  if (nextUrlSyncKey !== urlSyncKey) {
    setUrlSyncKey(nextUrlSyncKey);
    setStatusFilter(initialStatus);
    setSearchInput(requestedQuery);
    setSearchTerm(requestedQuery);
    setPage(1);
  }

  const params = new URLSearchParams({ status: statusFilter, days: String(daysBack), page: String(page) });
  if (searchTerm) params.set('q', searchTerm);
  const queueUrl = `/api/admin/reconciliation?${params.toString()}`;
  const { loading, error, reload } = useLoad(queueUrl, async (signal) => {
    try {
      const response = await fetch(queueUrl, { signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'ไม่สามารถโหลดรายการกระทบยอดได้');
      const rows: PaymentRecord[] = data.payments || [];
      const nextSummary: ReconciliationSummary = data.summary || { verifying: 0, failed: 0, pending: 0 };
      const nextPagination: Pagination = data.pagination || { page: 1, pageSize: MAX_BULK_SELECTION, total: rows.length, totalPages: 1 };
      setPayments(rows);
      setSummary(nextSummary);
      onSummaryChange?.(nextSummary);
      setPagination(nextPagination);
      loadedKeyRef.current = queueUrl;
      // Resolving the last items of a page can leave it empty while earlier pages remain.
      if (rows.length === 0 && nextPagination.total > 0 && page > nextPagination.totalPages) setPage(nextPagination.totalPages);
    } catch (caughtError) {
      // Rows from a different filter must not stay on screen under the new filter's label.
      if (!signal.aborted && loadedKeyRef.current !== queueUrl) setPayments([]);
      throw caughtError;
    } finally {
      if (!signal.aborted) setSelection(new Set());
    }
  });
  const loadError = loadErrorMessage(error, 'ไม่สามารถโหลดรายการกระทบยอดได้');
  // A selection belongs to the rows it was made on: it is empty while rows load and starts over when they arrive.
  const selected = loading ? NO_SELECTION : selection;

  // Load the facts a reviewer needs whenever a single-payment decision dialog opens.
  const caseTargetId = actionIntent?.type === 'single' ? actionIntent.payment.id : null;
  const caseUrl = `/api/admin/reconciliation/${caseTargetId}`;
  const caseLoad = useLoad(caseTargetId ? caseUrl : null, async (signal) => {
    const response = await fetch(caseUrl, { signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'ไม่สามารถโหลดรายละเอียดรายการได้');
    setCaseFacts(data as ReconciliationCase);
  });
  const caseState: ReconciliationCaseState = caseLoad.error
    ? { status: 'error', message: loadErrorMessage(caseLoad.error, 'ไม่สามารถโหลดรายละเอียดรายการได้') }
    : caseLoad.loading || !caseFacts
      ? { status: 'loading' }
      : { status: 'ready', data: caseFacts };

  const caseBlockReason = actionIntent?.type === 'single'
    ? describeCaseBlock(caseState, actionIntent.payment.status)
    : null;

  const changeStatus = (next: StatusFilter) => {
    setStatusFilter(next);
    setPage(1);
  };
  const changeDays = (next: DaysFilter) => {
    setDaysBack(next);
    setPage(1);
  };
  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    setSearchTerm(searchInput.trim());
    setPage(1);
  };
  const clearSearch = () => {
    setSearchInput('');
    setSearchTerm('');
    setPage(1);
  };

  const openAction = (intent: Exclude<ActionIntent, null>) => {
    setReason('');
    setActionError('');
    setActionIntent(intent);
  };

  const handleAction = async () => {
    if (!actionIntent) return;
    const normalizedReason = reason.trim();
    if (normalizedReason.length < 5) {
      setActionError('เหตุผลต้องมีอย่างน้อย 5 ตัวอักษร');
      return;
    }

    setActionLoading(true);
    setActionError('');
    setMessage(null);
    try {
      const isBulk = actionIntent.type === 'bulk';
      const response = await fetch(isBulk ? '/api/admin/reconciliation' : `/api/admin/reconciliation/${actionIntent.payment.id}/retry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isBulk
          ? { action: 'mark_failed', paymentIds: Array.from(selected), reason: normalizedReason }
          : { action: actionIntent.action, reason: normalizedReason }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'ดำเนินการไม่สำเร็จ');
      setMessage({ type: 'success', text: data.message || 'ดำเนินการสำเร็จ' });
      setActionIntent(null);
      setReason('');
      setSelection(new Set());
      await reload();
    } catch (caughtError) {
      setActionError(caughtError instanceof Error ? caughtError.message : 'เกิดข้อผิดพลาดในการเชื่อมต่อ');
    } finally {
      setActionLoading(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelection((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_BULK_SELECTION) next.add(id);
      return next;
    });
  };

  const selectablePayments = payments.slice(0, MAX_BULK_SELECTION);
  const allSelectableSelected = selectablePayments.length > 0 && selectablePayments.every((payment) => selected.has(payment.id));
  const toggleSelectAll = () => {
    setSelection(allSelectableSelected ? new Set() : new Set(selectablePayments.map((payment) => payment.id)));
  };
  const selectionAtLimit = selected.size >= MAX_BULK_SELECTION;
  // After a failed refresh the rows on screen may be out of date, so mutations stay off until a reload succeeds.
  const showingStaleRows = Boolean(loadError) && payments.length > 0;

  const formatDate = (date: string | null) => formatThaiShortDateTime(date);
  const formatAmount = (amount: string | number) => formatTHBExact(amount);
  const statusTone = (status: string) => status === 'completed' ? 'success' : status === 'failed' ? 'danger' : status === 'verifying' ? 'warning' : 'info';

  const selectedPayments = payments.filter((payment) => selected.has(payment.id));
  const selectedTotalAmount = selectedPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);

  const intentTitle = actionIntent?.type === 'bulk'
    ? `ทำเครื่องหมาย ${selected.size.toLocaleString('th-TH')} รายการว่าล้มเหลว`
    : actionIntent?.action === 'approve'
      ? 'อนุมัติรายการชำระเงิน'
      : 'ปฏิเสธรายการชำระเงิน';
  const isDestructive = actionIntent?.type === 'bulk' || actionIntent?.action === 'reject';

  return (
    <div className="grid gap-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <AdminMetricCard label="รอตรวจสอบ" value={summary.verifying.toLocaleString('th-TH')} tone="warning" detail="ควรตรวจหลักฐานและปิดงาน" />
        <AdminMetricCard label="ล้มเหลว" value={summary.failed.toLocaleString('th-TH')} tone="danger" detail="ตรวจสาเหตุและประวัติ retry" />
        <AdminMetricCard label="รอดำเนินการ" value={summary.pending.toLocaleString('th-TH')} tone="info" detail="รายการที่ยังไม่สิ้นสุด" />
      </div>

      <AdminSection
        title="คิวตรวจสอบสลิปและกระทบยอด"
        description={`${daysBack === 'all' ? 'ทุกช่วงเวลา' : `ย้อนหลัง ${daysBack.toLocaleString('th-TH')} วัน`} · เลือกอยู่ ${selected.size.toLocaleString('th-TH')}/${MAX_BULK_SELECTION} รายการ`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {statusFilter === 'verifying' && selected.size > 0 && !showingStaleRows ? (
              <Button variant="destructive" size="sm" onClick={() => openAction({ type: 'bulk' })}>ทำเครื่องหมายว่าล้มเหลว</Button>
            ) : null}
            <Button variant="outline" size="sm" disabled={loading} onClick={() => void reload()}>
              <RefreshCw data-icon="inline-start" className={loading ? 'animate-spin motion-reduce:animate-none' : undefined} aria-hidden />
              รีเฟรช
            </Button>
          </div>
        }
      >
        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
          <ToggleGroup
            type="single"
            value={statusFilter}
            onValueChange={(value) => { if (value) changeStatus(value as StatusFilter); }}
            variant="outline"
            spacing={0}
            aria-label="กรองสถานะกระทบยอด"
            className="max-w-full overflow-x-auto"
          >
            {(Object.keys(statusLabels) as StatusFilter[]).map((status) => (
              <ToggleGroupItem key={status} value={status}>{statusLabels[status]} {countFor(summary, status).toLocaleString('th-TH')}</ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <form className="flex items-center gap-2" role="search" onSubmit={submitSearch}>
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="ค้นหาเลขธุรกรรมหรืออีเมล"
                aria-label="ค้นหาเลขธุรกรรมหรืออีเมล"
                maxLength={100}
                className="w-56"
              />
              <Button type="submit" variant="outline" size="sm"><Search data-icon="inline-start" aria-hidden />ค้นหา</Button>
            </form>
            <div className="flex items-center gap-2">
              <span className="text-sm whitespace-nowrap text-muted-foreground">ช่วงเวลา</span>
              <NativeSelect value={String(daysBack)} onChange={(event) => changeDays(event.target.value === 'all' ? 'all' : Number(event.target.value))} aria-label="ช่วงเวลา">
                {DAY_OPTIONS.map((days) => <NativeSelectOption key={days} value={String(days)}>{days === 'all' ? 'ทั้งหมด' : `ย้อนหลัง ${days} วัน`}</NativeSelectOption>)}
              </NativeSelect>
            </div>
          </div>
        </div>
        {searchTerm ? (
          <p className="mb-4 text-sm text-muted-foreground">
            ผลค้นหา &quot;{searchTerm}&quot; ·{' '}
            <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={clearSearch}>ล้างการค้นหา</Button>
          </p>
        ) : null}

        {message ? (
          <Alert variant={message.type === 'error' ? 'destructive' : 'success'} role={message.type === 'error' ? 'alert' : 'status'} className="mb-5">
            {message.type === 'error' ? <XCircle aria-hidden /> : <CheckCircle2 aria-hidden />}
            <AlertTitle>{message.type === 'error' ? 'ดำเนินการไม่สำเร็จ' : 'ดำเนินการสำเร็จ'}</AlertTitle>
            <AlertDescription>{message.text}</AlertDescription>
          </Alert>
        ) : null}
        {!loading && loadError ? (
          <AdminErrorState
            title={showingStaleRows ? 'รีเฟรชไม่สำเร็จ ข้อมูลด้านล่างอาจไม่เป็นปัจจุบัน' : undefined}
            description={showingStaleRows ? `${loadError} · อนุมัติและปฏิเสธถูกปิดไว้จนกว่าจะโหลดสำเร็จ` : loadError}
            action={<Button variant="outline" onClick={() => void reload()}>ลองใหม่</Button>}
          />
        ) : null}
        {loading ? (
          <AdminLoadingState title="กำลังโหลดคิวกระทบยอด" />
        ) : payments.length === 0 && loadError ? null : payments.length === 0 ? (
          <AdminEmptyState icon={<ShieldAlert aria-hidden />} title={`ไม่พบรายการ${statusLabels[statusFilter]}`} description={searchTerm ? 'ไม่มีรายการที่ตรงกับคำค้นในช่วงเวลาที่เลือก ลองล้างการค้นหาหรือเปลี่ยนช่วงเวลา' : 'ไม่มีรายการในช่วงเวลาที่เลือก ลองเปลี่ยนสถานะหรือช่วงเวลา'} tone="success" />
        ) : (
          <Table className={adminStackedTableClass}>
            <TableHeader>
              <TableRow>
                {statusFilter === 'verifying' ? (
                  <TableHead className="w-10">
                    <Checkbox checked={allSelectableSelected} onCheckedChange={toggleSelectAll} disabled={showingStaleRows} aria-label={payments.length > MAX_BULK_SELECTION ? `เลือก ${MAX_BULK_SELECTION} รายการแรก` : 'เลือกทุกรายการ'} />
                  </TableHead>
                ) : null}
                <TableHead>วันที่</TableHead>
                <TableHead>ผู้ชำระ</TableHead>
                <TableHead>รายการ</TableHead>
                <TableHead className="text-right">จำนวน</TableHead>
                <TableHead>สถานะ</TableHead>
                <TableHead className="text-center">ลองซ้ำ</TableHead>
                <TableHead className="text-right">จัดการ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.map((payment) => (
                <TableRow key={payment.id}>
                  {statusFilter === 'verifying' ? (
                    <TableCell className="max-md:absolute max-md:top-4 max-md:right-4">
                      <Checkbox
                        checked={selected.has(payment.id)}
                        onCheckedChange={() => toggleSelect(payment.id)}
                        disabled={showingStaleRows || (selectionAtLimit && !selected.has(payment.id))}
                        aria-label={`เลือกธุรกรรม ${payment.id}`}
                      />
                    </TableCell>
                  ) : null}
                  <TableCell
                    className={statusFilter === 'verifying' ? 'whitespace-nowrap text-muted-foreground max-md:pr-10' : 'whitespace-nowrap text-muted-foreground'}
                    data-label="วันที่"
                  >
                    {formatDate(payment.createdAt)}
                  </TableCell>
                  <TableCell className="max-md:col-span-2" data-label="ผู้ชำระ">
                    {payment.userId ? (
                      <Link
                        href={`/admin/users/${payment.userId}`}
                        className="inline-block rounded-sm font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      >
                        {payment.userName || '-'}
                      </Link>
                    ) : (
                      <div className="font-medium">{payment.userName || '-'}</div>
                    )}
                    <div className="mt-1 text-xs text-muted-foreground">{payment.userEmail || '-'}</div>
                  </TableCell>
                  <TableCell className="max-md:col-span-2" data-label="รายการ">
                    <div className="max-w-64 truncate font-medium max-md:max-w-none max-md:whitespace-normal">{payment.itemTitle || payment.courseTitle || payment.bundleTitle || '-'}</div>
                    <div className="mt-1 font-mono text-xs text-muted-foreground">{payment.bundleId ? 'ชุดคอร์ส' : 'คอร์ส'} · {payment.id.slice(0, 8)}</div>
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums" data-label="จำนวน">{formatAmount(payment.amount)}</TableCell>
                  <TableCell className={payment.lastSlipRefusal ? 'max-md:col-span-2' : undefined} data-label="สถานะ">
                    <AdminStatusBadge tone={statusTone(payment.status)}>{statusLabels[payment.status as StatusFilter] || payment.status}</AdminStatusBadge>
                    {payment.lastSlipRefusal ? (
                      <div className="mt-1.5 max-w-56 text-xs leading-5 whitespace-normal text-muted-foreground max-md:max-w-none">
                        <span className="block text-foreground">{describeSlipRefusal(payment.lastSlipRefusal.reason)}</span>
                        ส่งสลิปล่าสุด {formatDate(payment.lastSlipRefusal.at)}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-center tabular-nums text-muted-foreground" data-label="ลองซ้ำ">{payment.retryCount || 0}</TableCell>
                  <TableCell className="max-md:col-span-2" data-label="จัดการ">
                    <div className="flex justify-end gap-2 max-md:justify-start max-md:pt-1">
                      {payment.status === 'pending' || payment.status === 'verifying' || payment.status === 'failed' ? (
                        <>
                          <Button size="sm" variant="outline" disabled={showingStaleRows} onClick={() => openAction({ type: 'single', payment, action: 'approve' })}>อนุมัติ</Button>
                          <Button size="sm" variant="destructive" disabled={showingStaleRows} onClick={() => openAction({ type: 'single', payment, action: 'reject' })}>ปฏิเสธ</Button>
                        </>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {!loading && payments.length > 0 ? (
          <nav className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" aria-label="เลื่อนหน้าคิวกระทบยอด">
            <p className="text-sm text-muted-foreground">
              แสดง {((pagination.page - 1) * pagination.pageSize + 1).toLocaleString('th-TH')}–{((pagination.page - 1) * pagination.pageSize + payments.length).toLocaleString('th-TH')} จาก {pagination.total.toLocaleString('th-TH')} รายการ (เรียงรายการที่รอนานที่สุดก่อน)
            </p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                <ChevronLeft data-icon="inline-start" aria-hidden />ก่อนหน้า
              </Button>
              <span className="text-sm tabular-nums text-muted-foreground">หน้า {pagination.page.toLocaleString('th-TH')}/{pagination.totalPages.toLocaleString('th-TH')}</span>
              <Button variant="outline" size="sm" disabled={page >= pagination.totalPages} onClick={() => setPage(page + 1)}>
                ถัดไป<ChevronRight data-icon="inline-end" aria-hidden />
              </Button>
            </div>
          </nav>
        ) : null}
      </AdminSection>

      <Dialog
        open={Boolean(actionIntent)}
        onOpenChange={(open) => {
          if (!open && !actionLoading) {
            setActionIntent(null);
            setReason('');
            setActionError('');
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{intentTitle}</DialogTitle>
            <DialogDescription>ระบุเหตุผลและหลักฐานประกอบอย่างน้อย 5 ตัวอักษร ระบบจะเก็บไว้สำหรับตรวจสอบย้อนหลัง</DialogDescription>
          </DialogHeader>
          {actionIntent?.type === 'single' ? (
            <ReconciliationCaseDetails
              state={caseState}
              rowStatus={actionIntent.payment.status}
              onRetry={() => void caseLoad.reload()}
            />
          ) : actionIntent?.type === 'bulk' ? (
            <div className="rounded-lg border border-border bg-muted/40 p-3.5 text-sm">
              <dl className="grid gap-2 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">จำนวนรายการที่เลือก</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                    {selectedPayments.length.toLocaleString('th-TH')} รายการ
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">ยอดรวมทั้งหมด</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                    {formatAmount(selectedTotalAmount)}
                  </dd>
                </div>
              </dl>
              <p className="mt-2.5 border-t border-border pt-2.5 text-xs text-muted-foreground">
                รายการที่เลือกทั้งหมดจะถูกเปลี่ยนสถานะเป็นล้มเหลวและไม่ได้รับสิทธิ์เข้าเรียน
              </p>
            </div>
          ) : null}
          {actionError ? <Alert variant="destructive"><AlertTitle>ดำเนินการไม่สำเร็จ</AlertTitle><AlertDescription>{actionError}</AlertDescription></Alert> : null}
          <Field data-invalid={Boolean(reason && reason.trim().length < 5)}>
            <FieldLabel htmlFor="reconciliation-reason">เหตุผลและหลักฐาน</FieldLabel>
            <Textarea id="reconciliation-reason" value={reason} onChange={(event) => setReason(event.target.value)} rows={4} placeholder="อธิบายสิ่งที่ตรวจสอบและเหตุผลของการตัดสินใจ" />
            <FieldDescription>อย่างน้อย 5 ตัวอักษร</FieldDescription>
            {reason && reason.trim().length < 5 ? <FieldError>กรุณาระบุรายละเอียดเพิ่มเติม</FieldError> : null}
          </Field>
          <DialogFooter>
            <Button variant="outline" disabled={actionLoading} onClick={() => setActionIntent(null)}>ยกเลิก</Button>
            <Button variant={isDestructive ? 'destructive' : 'default'} disabled={actionLoading || reason.trim().length < 5 || Boolean(caseBlockReason)} onClick={() => void handleAction()}>
              {actionLoading ? <AdminPendingLabel>กำลังดำเนินการ</AdminPendingLabel> : isDestructive ? 'ยืนยันการปฏิเสธ' : 'ยืนยันการอนุมัติ'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
