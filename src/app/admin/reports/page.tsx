'use client';

import Link from 'next/link';
import { useState } from 'react';
import { BookOpen, CircleAlert, Download, History, ReceiptText, TrendingUp } from 'lucide-react';

import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  AdminMetricCard,
  AdminPageHeader,
  AdminPendingLabel,
  AdminSection,
} from '@/components/admin/ui/AdminOperations';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { showToast } from '@/components/ui/Toast';
import { loadErrorMessage, useLoad } from '@/lib/hooks/use-load';

interface Overview {
  totalRevenue: number;
  totalTransactions: number;
  totalUsers: number;
  totalEnrollments: number;
  totalCourses: number;
}

interface RecentStats {
  newUsers: number;
  newEnrollments: number;
  revenue: number;
}

interface MonthlyData {
  month: string;
  revenue?: number;
  transactions?: number;
  count?: number;
}

interface RevenueByCourse {
  courseId: string;
  courseTitle: string;
  revenue: number;
  transactions: number;
}

interface RevenueByBundle {
  bundleId: string;
  bundleTitle: string;
  revenue: number;
  transactions: number;
}

interface PaymentMethod {
  method: string;
  count: number;
  revenue: number;
}

interface ReportData {
  overview: Overview;
  recentStats: RecentStats;
  monthlyRevenue: MonthlyData[];
  revenueByCourse: RevenueByCourse[];
  revenueByBundle: RevenueByBundle[];
  paymentMethods: PaymentMethod[];
}

type ReportTab = 'sales' | 'export';

const tabs: Array<{ id: ReportTab; label: string }> = [
  { id: 'sales', label: 'สรุปยอดขาย' },
  { id: 'export', label: 'ส่งออกข้อมูล (CSV)' },
];

const exportOptions = [
  { type: 'payments', title: 'รายงานการชำระเงิน', description: 'ข้อมูลการชำระเงินทั้งหมดในช่วงที่เลือก' },
  { type: 'revenue-monthly', title: 'รายได้รายเดือน', description: 'สรุปรายได้แยกตามเดือนสำหรับทำบัญชี' },
  { type: 'courses', title: 'รายงานคอร์ส', description: 'รายการคอร์ส จำนวนการลงทะเบียน และรายได้' },
  { type: 'enrollments', title: 'รายงานการลงทะเบียน', description: 'ข้อมูลการลงทะเบียนทั้งหมดในช่วงที่เลือก' },
  { type: 'users', title: 'รายงานผู้ใช้', description: 'รายชื่อผู้ใช้ทั้งหมดพร้อมข้อมูลการลงทะเบียน' },
];

const methodLabels: Record<string, string> = {
  stripe: 'บัตรเครดิต/เดบิต (Stripe)',
  promptpay: 'พร้อมเพย์ (PromptPay)',
  bank_transfer: 'โอนเงิน',
};

function formatCurrency(amount: number | string) {
  return new Intl.NumberFormat('th-TH', {
    style: 'currency',
    currency: 'THB',
  }).format(parseFloat(String(amount)));
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('th-TH').format(value);
}

function formatMonth(monthString: string) {
  if (!monthString) return '';
  const [year, month] = monthString.split('-');
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return months[parseInt(month) - 1] + ' ' + year;
}

function TrendList({
  items,
  getValue,
  formatValue,
  emptyDescription,
}: {
  items: MonthlyData[];
  getValue: (item: MonthlyData) => number;
  formatValue: (value: number) => string;
  emptyDescription: string;
}) {
  if (items.length === 0) {
    return <AdminEmptyState title="ไม่มีข้อมูลในช่วงนี้" description={emptyDescription} icon={<TrendingUp />} />;
  }

  const maximum = Math.max(...items.map(getValue), 1);

  return (
    <div className="flex flex-col gap-4">
      {items.map((item) => {
        const value = getValue(item);
        return (
          <div key={item.month} className="grid gap-2 sm:grid-cols-[90px_minmax(120px,1fr)_140px] sm:items-center">
            <span className="text-xs font-medium text-muted-foreground">{formatMonth(item.month)}</span>
            <Progress value={(value / maximum) * 100} aria-label={formatValue(value)} />
            <span className="text-left text-sm font-semibold tabular-nums text-foreground sm:text-right">
              {formatValue(value)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default function AdminReportsPage() {
  const [data, setData] = useState<ReportData | null>(null);
  const [period, setPeriod] = useState('12');
  const [activeTab, setActiveTab] = useState<ReportTab>('sales');
  const [exporting, setExporting] = useState<string | null>(null);
  const [exportError, setExportError] = useState('');

  const reportsUrl = '/api/admin/reports?period=' + period;
  const { loading, error: loadFailure, reload } = useLoad(reportsUrl, async (signal) => {
    let res: Response;
    let json: ReportData & { error?: string };
    try {
      res = await fetch(reportsUrl, { signal });
      json = await res.json().catch(() => ({} as ReportData & { error?: string }));
    } catch (fetchError) {
      if (!signal.aborted) console.error('Error fetching reports:', fetchError);
      throw new Error('เกิดข้อผิดพลาดในการเชื่อมต่อ');
    }
    if (!res.ok) throw new Error(json.error || 'เกิดข้อผิดพลาดในการดึงข้อมูล');
    setData(json);
  });
  const error = loadErrorMessage(loadFailure, 'เกิดข้อผิดพลาดในการเชื่อมต่อ');

  const handleExport = async (type: string) => {
    setExporting(type);
    setExportError('');
    try {
      const res = await fetch('/api/admin/reports/export?type=' + type + '&period=' + period);
      if (!res.ok) {
        const errorBody = await res.json().catch(() => null) as { error?: unknown } | null;
        const serverMessage = typeof errorBody?.error === 'string' ? errorBody.error.trim() : '';
        const message = res.status === 401 || res.status === 403
          ? 'ไม่มีสิทธิ์ส่งออกข้อมูล กรุณาเข้าสู่ระบบผู้ดูแลใหม่'
          : serverMessage === 'Invalid export type'
            ? 'ประเภทรายงานที่เลือกไม่ถูกต้อง'
            : serverMessage || 'ไม่สามารถส่งออกไฟล์ CSV ได้ กรุณาลองใหม่';
        throw new Error(message);
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = type + '-report.csv';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.URL.revokeObjectURL(url);
    } catch (caughtError) {
      console.error('Export error:', caughtError);
      const message = caughtError instanceof Error && caughtError.message
        ? caughtError.message
        : 'เกิดข้อผิดพลาดในการส่งออกข้อมูล กรุณาลองใหม่';
      setExportError(message);
      showToast(message, 'error');
    } finally {
      setExporting(null);
    }
  };

  if (loading && !data) {
    return <AdminLoadingState title="กำลังโหลดรายงาน" description="กำลังรวบรวมข้อมูลตามช่วงเวลาที่เลือก" />;
  }

  if (error) {
    return (
      <AdminErrorState
        title="โหลดรายงานไม่สำเร็จ"
        description={error}
        action={
          <Button variant="outline" size="sm" onClick={() => void reload()}>
            ลองใหม่
          </Button>
        }
      />
    );
  }

  if (!data) return null;

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        eyebrow="สถิติและบัญชี"
        title="รายงานยอดขายและส่งออกข้อมูล"
        description="ดูสรุปรายได้แยกตามเดือน คอร์ส ชุดคอร์ส และดาวน์โหลดไฟล์ CSV ไปใช้งานต่อ"
        actions={
          <>
            <Select value={period} onValueChange={setPeriod}>
              <SelectTrigger className="w-44" aria-label="ช่วงเวลารายงาน">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="3">3 เดือนล่าสุด</SelectItem>
                  <SelectItem value="6">6 เดือนล่าสุด</SelectItem>
                  <SelectItem value="12">12 เดือนล่าสุด</SelectItem>
                  <SelectItem value="24">24 เดือนล่าสุด</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
            <Button asChild variant="outline">
              <Link href="/admin/audit-logs">
                <History data-icon="inline-start" aria-hidden />
                บันทึกกิจกรรมระบบ
              </Link>
            </Button>
          </>
        }
      />

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as ReportTab)}
        className="gap-6"
      >
        <TabsList className="h-auto flex-wrap justify-start">
          {tabs.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="sales" className="flex flex-col gap-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <AdminMetricCard
              label="รายได้สะสมทั้งหมด"
              value={formatCurrency(data.overview.totalRevenue)}
              detail={formatNumber(data.overview.totalTransactions) + ' รายการชำระเงินสำเร็จ'}
              icon={<ReceiptText />}
              tone="success"
            />
            <AdminMetricCard
              label="รายได้ 30 วันล่าสุด"
              value={formatCurrency(data.recentStats.revenue)}
              detail={formatNumber(data.recentStats.newEnrollments) + ' การลงทะเบียนใหม่'}
              icon={<TrendingUp />}
              tone="info"
            />
            <AdminMetricCard
              label="ผู้เรียนและคอร์สทั้งหมด"
              value={formatNumber(data.overview.totalUsers)}
              detail={`${formatNumber(data.overview.totalEnrollments)} การลงทะเบียน · ${formatNumber(data.overview.totalCourses)} คอร์ส`}
              icon={<BookOpen />}
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
            <AdminSection title="รายได้รายเดือน" description="เทียบสัดส่วนกับเดือนที่มีรายได้สูงสุดในช่วงที่เลือก">
              <TrendList
                items={data.monthlyRevenue}
                getValue={(item) => item.revenue || 0}
                formatValue={formatCurrency}
                emptyDescription="ยังไม่มีรายได้ในช่วงเวลาที่เลือก"
              />
            </AdminSection>

            <AdminSection title="ช่องทางการชำระเงิน" description="จำนวนธุรกรรมและรายได้แยกตามช่องทาง">
              {data.paymentMethods.length === 0 ? (
                <AdminEmptyState title="ไม่มีข้อมูล" description="ยังไม่มีวิธีชำระเงินในช่วงที่เลือก" icon={<ReceiptText />} />
              ) : (
                <div className="flex flex-col gap-3">
                  {data.paymentMethods.map((method) => (
                    <div key={method.method || 'unknown'} className="rounded-xl border border-border p-4">
                      <p className="font-medium text-foreground">{methodLabels[method.method] || method.method || 'ไม่ระบุ'}</p>
                      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                        <span>{formatNumber(method.count)} รายการ</span>
                        <span className="font-semibold tabular-nums text-foreground">{formatCurrency(method.revenue)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </AdminSection>
          </div>

          <AdminSection title="รายได้ตามคอร์ส" description="10 คอร์สที่สร้างรายได้สูงสุด">
            {data.revenueByCourse.length === 0 ? (
              <AdminEmptyState title="ไม่มีข้อมูล" description="ยังไม่มีรายได้จากคอร์สในช่วงที่เลือก" icon={<BookOpen />} />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>คอร์ส</TableHead>
                    <TableHead className="text-right">รายได้</TableHead>
                    <TableHead className="text-right">รายการ</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.revenueByCourse.map((course) => (
                    <TableRow key={course.courseId}>
                      <TableCell className="font-medium">{course.courseTitle || 'ไม่ระบุ'}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums text-[var(--color-success-strong)]">
                        {formatCurrency(course.revenue)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {formatNumber(course.transactions)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </AdminSection>

          {data.revenueByBundle.length > 0 ? (
            <AdminSection title="รายได้ตามชุดคอร์ส" description="10 ชุดคอร์สที่สร้างรายได้สูงสุด">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ชุดคอร์ส</TableHead>
                    <TableHead className="text-right">รายได้</TableHead>
                    <TableHead className="text-right">รายการ</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.revenueByBundle.map((bundle) => (
                    <TableRow key={bundle.bundleId}>
                      <TableCell className="font-medium">{bundle.bundleTitle || 'ไม่ระบุ'}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums text-[var(--color-success-strong)]">
                        {formatCurrency(bundle.revenue)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {formatNumber(bundle.transactions)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </AdminSection>
          ) : null}
        </TabsContent>

        <TabsContent value="export">
          <AdminSection
            title="ส่งออกข้อมูลเป็น CSV"
            description={'ดาวน์โหลดข้อมูลสำหรับ Excel หรือทำบัญชี โดยใช้ช่วง ' + period + ' เดือนล่าสุด'}
          >
            {exportError ? (
              <Alert variant="destructive" className="mb-4">
                <CircleAlert aria-hidden />
                <AlertTitle>ส่งออกไฟล์ CSV ไม่สำเร็จ</AlertTitle>
                <AlertDescription>{exportError}</AlertDescription>
              </Alert>
            ) : null}
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {exportOptions.map((option) => {
                const pending = exporting === option.type;
                return (
                  <Card key={option.type} className="rounded-xl shadow-none">
                    <CardHeader>
                      <CardTitle>{option.title}</CardTitle>
                      <CardDescription className="leading-5">{option.description}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Button className="w-full" disabled={exporting !== null} aria-busy={pending} onClick={() => handleExport(option.type)}>
                        {pending ? (
                          <AdminPendingLabel>กำลังส่งออก...</AdminPendingLabel>
                        ) : (
                          <>
                            <Download data-icon="inline-start" aria-hidden />
                            ดาวน์โหลด CSV
                          </>
                        )}
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </AdminSection>
        </TabsContent>
      </Tabs>
    </div>
  );
}
