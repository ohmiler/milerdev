'use client';

import { ArrowLeft, Award, Ban, BookOpen, ExternalLink, Plus, RotateCcw, Search, ShieldAlert, WalletCards } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';

import {
  AdminUserLifecycleAction,
  AdminUserLifecycleBadge,
} from '@/components/admin/AdminUserLifecycleControls';
import InstructorProfileForm, { type InstructorProfile } from '@/components/admin/InstructorProfileForm';
import { AdminConfirmActionDialog } from '@/components/admin/ui/AdminConfirmActionDialog';
import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  AdminMetricCard,
  AdminPageHeader,
  AdminPendingLabel,
  AdminSection,
  AdminStatusBadge,
  adminStackedTableClass,
} from '@/components/admin/ui/AdminOperations';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { showToast } from '@/components/ui/Toast';
import { loadErrorMessage, useLoad } from '@/lib/hooks/use-load';
import {
  applyAuthoritativeLifecycleState,
  getLifecyclePresentation,
  lifecycleDeactivationDialog,
  lifecycleMutationFeedback,
  type AdminUserLifecycleAction as AdminUserLifecycleActionName,
  type AuthoritativeLifecycleUser,
} from '@/lib/users/admin-lifecycle-ui';

interface UserInfo extends InstructorProfile {
  id: string;
  name: string | null;
  email: string;
  role: 'student' | 'instructor' | 'admin';
  createdAt: string;
  lifecycleStatus: 'active' | 'inactive';
  deactivatedAt: string | null;
}

interface Enrollment {
  id: string;
  courseId: string | null;
  enrolledAt: string | null;
  progressPercent: number | null;
  completedAt: string | null;
  revokedAt: string | null;
  courseTitle: string | null;
  courseSlug: string | null;
  coursePrice: string | null;
  courseImage: string | null;
}

interface LearnerPayment {
  id: string;
  amount: string;
  method: 'stripe' | 'promptpay' | 'bank_transfer';
  status: 'pending' | 'verifying' | 'completed' | 'failed' | 'refunded';
  createdAt: string | null;
  itemTitle: string | null;
  courseTitle: string | null;
  bundleTitle: string | null;
}

interface LearnerCertificate {
  id: string;
  certificateCode: string;
  courseId: string | null;
  courseTitle: string;
  issuedAt: string | null;
  revokedAt: string | null;
  revokedReason?: string | null;
}

const paymentStatusText: Record<LearnerPayment['status'], string> = {
  pending: 'รอชำระ',
  verifying: 'รอตรวจสลิป',
  completed: 'สำเร็จ',
  failed: 'ไม่สำเร็จ',
  refunded: 'คืนเงินแล้ว',
};
const paymentStatusTone = (status: LearnerPayment['status']) => status === 'completed' ? 'success' : status === 'failed' ? 'danger' : status === 'pending' || status === 'verifying' ? 'warning' : 'neutral';
const paymentMethodText: Record<LearnerPayment['method'], string> = { stripe: 'บัตร (Stripe)', promptpay: 'พร้อมเพย์', bank_transfer: 'โอนเงิน' };

function getReconciliationHref(payment: Pick<LearnerPayment, 'id' | 'method' | 'status'>) {
  if (payment.method !== 'promptpay' || !['pending', 'verifying', 'failed'].includes(payment.status)) return null;
  return `/admin/payments?tab=reconciliation&status=${payment.status}&q=${encodeURIComponent(payment.id)}`;
}

interface AvailableCourse {
  id: string;
  title: string;
  slug: string;
  price: string | null;
}

export default function AdminUserDetailPage() {
  const params = useParams();
  const router = useRouter();
  const userId = params.id as string;
  const [user, setUser] = useState<UserInfo | null>(null);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [availableCourses, setAvailableCourses] = useState<AvailableCourse[]>([]);
  const [learnerPayments, setLearnerPayments] = useState<LearnerPayment[] | null>(null);
  const [learnerCertificates, setLearnerCertificates] = useState<LearnerCertificate[] | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Enrollment | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [addCourseOpen, setAddCourseOpen] = useState(false);
  const [grantTarget, setGrantTarget] = useState<AvailableCourse | null>(null);
  const [grantError, setGrantError] = useState('');
  const [restoreTarget, setRestoreTarget] = useState<Enrollment | null>(null);
  const [restoreError, setRestoreError] = useState('');
  const [enrollingCourseId, setEnrollingCourseId] = useState<string | null>(null);
  const [searchAvailable, setSearchAvailable] = useState('');
  const [lifecycleConfirm, setLifecycleConfirm] = useState(false);
  const [updatingLifecycle, setUpdatingLifecycle] = useState(false);
  const [revokeCertTarget, setRevokeCertTarget] = useState<LearnerCertificate | null>(null);
  const [revokeCertReason, setRevokeCertReason] = useState('');
  const [revokingCert, setRevokingCert] = useState(false);
  const [revokeCertError, setRevokeCertError] = useState('');
  const [restoringCertId, setRestoringCertId] = useState<string | null>(null);

  const userDataUrl = `/api/admin/users/${userId}/enrollments`;
  const { loading, error, reload: reloadUserData } = useLoad(userId ? userDataUrl : null, async () => {
    const response = await fetch(userDataUrl);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 404) {
        showToast('ไม่พบข้อมูลผู้ใช้', 'error');
        router.push('/admin/users');
        return;
      }
      throw new Error(data.error || 'ไม่สามารถโหลดข้อมูลผู้ใช้ได้');
    }
    setUser(data.user);
    setEnrollments(data.enrollments || []);
    setAvailableCourses(data.availableCourses || []);
  });
  const loadError = loadErrorMessage(error, 'ไม่สามารถโหลดข้อมูลผู้ใช้ได้');

  // Payments and certificates load alongside the enrollments; a failure here leaves the rest of the page usable.
  const paymentsUrl = `/api/admin/payments?userId=${encodeURIComponent(userId)}&limit=50`;
  const certificatesUrl = `/api/admin/certificates?userId=${encodeURIComponent(userId)}`;
  const { error: historyFailure, reload: reloadHistory } = useLoad(userId ? paymentsUrl : null, async () => {
    const [paymentResponse, certificateResponse] = await Promise.all([fetch(paymentsUrl), fetch(certificatesUrl)]);
    if (!paymentResponse.ok || !certificateResponse.ok) throw new Error('history unavailable');
    const [paymentData, certificateData] = await Promise.all([paymentResponse.json(), certificateResponse.json()]);
    setLearnerPayments(paymentData.payments || []);
    setLearnerCertificates(certificateData.certificates || []);
  });
  const historyError = historyFailure ? 'โหลดประวัติการชำระเงินและใบรับรองไม่สำเร็จ' : '';

  const handleUnenroll = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const response = await fetch(`/api/admin/enrollments/${deleteTarget.id}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'ถอนสิทธิ์เรียนไม่สำเร็จ');
      setDeleteTarget(null);
      showToast('ถอนสิทธิ์เรียนสำเร็จ', 'success');
      await reloadUserData();
    } catch (caughtError) {
      setDeleteError(caughtError instanceof Error ? caughtError.message : 'ถอนสิทธิ์ไม่สำเร็จ');
    } finally {
      setDeleting(false);
    }
  };

  // Restoring is an admin grant on the revoked enrollment: the learner gets their progress back.
  const handleRestore = async (enrollment: Enrollment) => {
    if (enrollingCourseId || !enrollment.courseId) return;
    setEnrollingCourseId(enrollment.courseId);
    setRestoreError('');
    try {
      const response = await fetch(`/api/admin/users/${userId}/enrollments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseId: enrollment.courseId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'คืนสิทธิ์เรียนไม่สำเร็จ');
      setRestoreTarget(null);
      setRestoreError('');
      showToast(`คืนสิทธิ์ “${enrollment.courseTitle || 'คอร์ส'}” สำเร็จ`, 'success');
      await reloadUserData();
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : 'คืนสิทธิ์เรียนไม่สำเร็จ';
      setRestoreError(message);
      showToast(message, 'error');
    } finally {
      setEnrollingCourseId(null);
    }
  };

  const handleRevokeCertificate = async () => {
    if (!revokeCertTarget) return;
    const normalizedReason = revokeCertReason.trim();
    if (!normalizedReason) {
      setRevokeCertError('กรุณาระบุเหตุผลการเพิกถอนใบรับรอง');
      return;
    }
    setRevokingCert(true);
    setRevokeCertError('');
    try {
      const response = await fetch(`/api/admin/certificates/${revokeCertTarget.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'revoke', reason: normalizedReason }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'ไม่สามารถเพิกถอนใบรับรองได้');
      setRevokeCertTarget(null);
      setRevokeCertReason('');
      showToast('เพิกถอนใบรับรองสำเร็จ', 'success');
      await reloadHistory();
    } catch (caughtError) {
      setRevokeCertError(caughtError instanceof Error ? caughtError.message : 'ไม่สามารถเพิกถอนใบรับรองได้');
    } finally {
      setRevokingCert(false);
    }
  };

  const handleRestoreCertificate = async (certificate: LearnerCertificate) => {
    if (restoringCertId) return;
    setRestoringCertId(certificate.id);
    try {
      const response = await fetch(`/api/admin/certificates/${certificate.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore' }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'ไม่สามารถกู้คืนใบรับรองได้');
      showToast('กู้คืนใบรับรองสำเร็จ', 'success');
      await reloadHistory();
    } catch (caughtError) {
      showToast(caughtError instanceof Error ? caughtError.message : 'ไม่สามารถกู้คืนใบรับรองได้', 'error');
    } finally {
      setRestoringCertId(null);
    }
  };

  const enrollmentAction = (enrollment: Enrollment) => enrollment.revokedAt ? (
    <Button
      variant="outline"
      size="sm"
      disabled={Boolean(enrollingCourseId) || !enrollment.courseId}
      onClick={() => {
        setRestoreError('');
        setRestoreTarget(enrollment);
      }}
    >
      <RotateCcw data-icon="inline-start" aria-hidden />
      {enrollingCourseId && enrollingCourseId === enrollment.courseId ? 'กำลังคืนสิทธิ์' : 'คืนสิทธิ์'}
      <span className="sr-only">คอร์ส {enrollment.courseTitle || ''}</span>
    </Button>
  ) : (
    <Button
      variant="outline"
      size="sm"
      className="border-destructive/30 text-destructive hover:bg-destructive-muted hover:text-destructive"
      onClick={() => { setDeleteError(''); setDeleteTarget(enrollment); }}
    >
      <Ban data-icon="inline-start" aria-hidden />
      ถอนสิทธิ์
      <span className="sr-only">คอร์ส {enrollment.courseTitle || ''}</span>
    </Button>
  );

  const handleEnroll = async (course: AvailableCourse) => {
    if (enrollingCourseId) return;
    setEnrollingCourseId(course.id);
    setGrantError('');
    try {
      const response = await fetch(`/api/admin/users/${userId}/enrollments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseId: course.id }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'เพิ่มสิทธิ์เข้าเรียนไม่สำเร็จ');
      setGrantTarget(null);
      setGrantError('');
      showToast(`เพิ่ม “${course.title}” สำเร็จ`, 'success');
      await reloadUserData();
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : 'เพิ่มสิทธิ์เข้าเรียนไม่สำเร็จ';
      setGrantError(message);
      showToast(message, 'error');
    } finally {
      setEnrollingCourseId(null);
    }
  };

  const executeLifecycleAction = async (action: AdminUserLifecycleActionName) => {
    if (!user) return;
    setUpdatingLifecycle(true);
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'ไม่สามารถเปลี่ยนสถานะบัญชีได้');
      setUser((current) => current
        ? applyAuthoritativeLifecycleState([current], (data.users || []) as AuthoritativeLifecycleUser[])[0] as UserInfo
        : current);
      showToast(lifecycleMutationFeedback(action, data.changedCount ?? 0, data.skippedCount ?? 0), 'success');
    } catch (caughtError) {
      showToast(caughtError instanceof Error ? caughtError.message : 'เปลี่ยนสถานะบัญชีไม่สำเร็จ กรุณาลองใหม่', 'error');
    } finally {
      setUpdatingLifecycle(false);
      if (action === 'deactivate') setLifecycleConfirm(false);
    }
  };

  const requestLifecycleAction = () => {
    if (!user) return;
    const { action } = getLifecyclePresentation(user.lifecycleStatus);
    if (action === 'deactivate') setLifecycleConfirm(true);
    else void executeLifecycleAction(action);
  };

  const formatDate = (dateString: string | null) => dateString
    ? new Date(dateString).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' })
    : '-';
  const roleText = (role: UserInfo['role']) => role === 'admin' ? 'ผู้ดูแลระบบ' : role === 'instructor' ? 'ผู้สอน' : 'ผู้เรียน';
  const formatPrice = (price: string | null) => parseFloat(price || '0') === 0 ? 'ฟรี' : new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' }).format(parseFloat(price || '0'));

  const activeEnrollments = enrollments.filter((enrollment) => !enrollment.revokedAt);
  const revokedEnrollmentsCount = enrollments.length - activeEnrollments.length;
  const completedCount = activeEnrollments.filter((enrollment) => enrollment.completedAt).length;
  const certifiedCourseIds = new Set((learnerCertificates ?? []).filter((certificate) => !certificate.revokedAt).map((certificate) => certificate.courseId));
  // A finished course without an active certificate is worth a look; it is otherwise flagged nowhere.
  const missingCertificate = (enrollment: Enrollment) => Boolean(learnerCertificates && !enrollment.revokedAt && enrollment.completedAt && enrollment.courseId && !certifiedCourseIds.has(enrollment.courseId));
  const formatAmount = (amount: string) => new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' }).format(Number(amount));
  const inProgressCount = activeEnrollments.filter((enrollment) => !enrollment.completedAt && (enrollment.progressPercent ?? 0) > 0).length;
  const filteredAvailable = availableCourses.filter((course) => course.title.toLowerCase().includes(searchAvailable.toLowerCase()));

  if (loading && !user) return <AdminLoadingState title="กำลังโหลดข้อมูลผู้ใช้" />;
  if (loadError && !user) return <AdminErrorState description={loadError} action={<Button variant="outline" onClick={() => void reloadUserData()}>ลองใหม่</Button>} />;
  if (!user) return null;

  return (
    <div className="grid gap-6">
      <AdminPageHeader
        eyebrow="ข้อมูลผู้เรียน"
        title={user.name || 'ไม่ระบุชื่อ'}
        description={`${user.email} · ${roleText(user.role)} · สมัครเมื่อ ${formatDate(user.createdAt)}`}
        actions={
          <>
            <Button asChild variant="outline"><Link href="/admin/users"><ArrowLeft data-icon="inline-start" aria-hidden />กลับไปรายชื่อ</Link></Button>
            <AdminUserLifecycleBadge status={user.lifecycleStatus} />
            <AdminUserLifecycleAction status={user.lifecycleStatus} pending={updatingLifecycle} onRequest={requestLifecycleAction} />
          </>
        }
        meta={user.lifecycleStatus === 'inactive' && user.deactivatedAt ? `ปิดใช้งานตั้งแต่ ${formatDate(user.deactivatedAt)} ข้อมูลการเรียนและธุรกรรมยังคงอยู่` : 'บัญชีนี้เข้าใช้งานระบบได้ตามสิทธิ์ปัจจุบัน'}
      />

      {user.lifecycleStatus === 'inactive' ? (
        <Alert><AlertTitle>บัญชีถูกปิดใช้งาน</AlertTitle><AlertDescription>ผู้ใช้เข้าสู่ระบบหรือใช้เซสชันเดิมไม่ได้ แต่การลงทะเบียน ความคืบหน้า การชำระเงิน และใบรับรองยังคงอยู่</AlertDescription></Alert>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-3" aria-label="สรุปการเรียนของผู้ใช้">
        <AdminMetricCard
          label="คอร์สที่ลงทะเบียน"
          value={activeEnrollments.length.toLocaleString('th-TH')}
          detail={revokedEnrollmentsCount > 0 ? `สิทธิ์เรียนที่ใช้งานอยู่ (ถอนสิทธิ์แล้ว ${revokedEnrollmentsCount.toLocaleString('th-TH')})` : 'สิทธิ์เรียนที่ยังอยู่ในบัญชี'}
          tone="info"
        />
        <AdminMetricCard label="เรียนจบ" value={completedCount.toLocaleString('th-TH')} detail="คอร์สที่ยังมีสิทธิ์และเรียนจบแล้ว" tone="success" />
        <AdminMetricCard label="กำลังเรียน" value={inProgressCount.toLocaleString('th-TH')} detail="มีสิทธิ์และเริ่มเรียนแล้วแต่ยังไม่จบ" tone="warning" />
      </section>

      {user.role === 'instructor' || user.role === 'admin' ? (
        <InstructorProfileForm key={user.id} userId={user.id} profile={{ headline: user.headline, bio: user.bio, profileLinks: user.profileLinks }} />
      ) : null}

      <AdminSection
        title="คอร์สที่ลงทะเบียน"
        description={revokedEnrollmentsCount > 0
          ? `ใช้งานอยู่ ${activeEnrollments.length.toLocaleString('th-TH')} คอร์ส · ถอนสิทธิ์แล้ว ${revokedEnrollmentsCount.toLocaleString('th-TH')} คอร์ส`
          : `${activeEnrollments.length.toLocaleString('th-TH')} คอร์ส`}
        actions={
          <Button
            size="sm"
            onClick={() => {
              setSearchAvailable('');
              setAddCourseOpen(true);
            }}
          >
            <Plus data-icon="inline-start" aria-hidden />
            เพิ่มคอร์ส
          </Button>
        }
      >
        {enrollments.length === 0 ? (
          <AdminEmptyState
            icon={<BookOpen aria-hidden />}
            title="ยังไม่มีคอร์สที่ลงทะเบียน"
            description="คลิกปุ่มเพิ่มคอร์สเพื่อมอบสิทธิ์เข้าเรียนให้ผู้เรียนคนนี้โดยตรง"
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setSearchAvailable('');
                  setAddCourseOpen(true);
                }}
              >
                <Plus data-icon="inline-start" aria-hidden />
                เพิ่มคอร์ส
              </Button>
            }
          />
        ) : (
          <Table className={adminStackedTableClass}>
            <TableHeader><TableRow><TableHead>คอร์ส</TableHead><TableHead>ความคืบหน้า</TableHead><TableHead>วันที่ลงทะเบียน</TableHead><TableHead>สถานะ</TableHead><TableHead className="text-right">จัดการ</TableHead></TableRow></TableHeader>
            <TableBody>
              {enrollments.map((enrollment) => {
                const progress = enrollment.progressPercent || 0;
                return (
                  <TableRow key={enrollment.id}>
                    <TableCell className="max-md:col-span-2" data-label="คอร์ส"><div className="font-medium">{enrollment.courseTitle || 'คอร์สที่ถูกลบ'}</div>{enrollment.coursePrice ? <div className="mt-1 text-xs text-muted-foreground">{formatPrice(enrollment.coursePrice)}</div> : null}</TableCell>
                    <TableCell className="max-md:col-span-2" data-label="ความคืบหน้า"><div className="flex min-w-0 items-center gap-3 md:min-w-32"><Progress value={progress} className="w-24 max-md:flex-1" aria-label={`ความคืบหน้า ${progress}%`} /><span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{progress}%</span></div></TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground" data-label="วันที่ลงทะเบียน">{formatDate(enrollment.enrolledAt)}</TableCell>
                    <TableCell data-label="สถานะ"><div className="flex flex-wrap gap-1.5">{enrollment.revokedAt ? <AdminStatusBadge tone="danger">ถอนสิทธิ์แล้ว</AdminStatusBadge> : null}<AdminStatusBadge tone={enrollment.completedAt ? 'success' : progress > 0 ? 'warning' : 'neutral'}>{enrollment.completedAt ? 'เรียนจบ' : progress > 0 ? 'กำลังเรียน' : 'ยังไม่เริ่ม'}</AdminStatusBadge>{missingCertificate(enrollment) ? <AdminStatusBadge tone="danger">ยังไม่มีใบรับรอง</AdminStatusBadge> : null}</div></TableCell>
                    <TableCell className="max-md:col-span-2" data-label="จัดการ"><div className="flex justify-end max-md:justify-start">{enrollmentAction(enrollment)}</div></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </AdminSection>

      <AdminSection title="ประวัติการชำระเงิน" description={learnerPayments ? `${learnerPayments.length.toLocaleString('th-TH')} รายการ` : undefined}>
        {historyError ? (
          <AdminErrorState description={historyError} action={<Button variant="outline" onClick={() => void reloadHistory()}>ลองใหม่</Button>} />
        ) : !learnerPayments ? (
          <AdminLoadingState title="กำลังโหลดประวัติการชำระเงิน" />
        ) : learnerPayments.length === 0 ? (
          <AdminEmptyState icon={<WalletCards aria-hidden />} title="ยังไม่มีรายการชำระเงิน" description="คอร์สที่ได้จากผู้ดูแลหรือคอร์สฟรีไม่มีรายการชำระเงิน" />
        ) : (
          <Table className={adminStackedTableClass}>
            <TableHeader><TableRow><TableHead>รายการ</TableHead><TableHead className="text-right">จำนวน</TableHead><TableHead>ช่องทาง</TableHead><TableHead>สถานะ</TableHead><TableHead>เวลา</TableHead></TableRow></TableHeader>
            <TableBody>
              {learnerPayments.map((payment) => {
                const reconciliationHref = getReconciliationHref(payment);
                return (
                  <TableRow key={payment.id}>
                    <TableCell className="max-md:col-span-2" data-label="รายการ"><div className="font-medium">{payment.bundleTitle || payment.courseTitle || payment.itemTitle || '-'}</div><div className="mt-1 font-mono text-xs text-muted-foreground">{payment.id}</div></TableCell>
                    <TableCell className="text-right font-semibold tabular-nums" data-label="จำนวน">{formatAmount(payment.amount)}</TableCell>
                    <TableCell data-label="ช่องทาง">{paymentMethodText[payment.method] ?? payment.method}</TableCell>
                    <TableCell data-label="สถานะ">
                      <div className="flex flex-col items-start gap-1">
                        <AdminStatusBadge tone={paymentStatusTone(payment.status)}>{paymentStatusText[payment.status] ?? payment.status}</AdminStatusBadge>
                        {reconciliationHref ? (
                          <Link href={reconciliationHref} className="text-xs font-medium text-link hover:underline">ตรวจสลิปเคสนี้</Link>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground" data-label="เวลา">{formatDate(payment.createdAt)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </AdminSection>

      <AdminSection title="ใบรับรอง" description={learnerCertificates ? `${learnerCertificates.length.toLocaleString('th-TH')} ใบ` : undefined}>
        {historyError ? (
          <AdminErrorState
            title="โหลดรายการใบรับรองไม่สำเร็จ"
            description="ไม่สามารถแสดงข้อมูลใบรับรองได้ในขณะนี้ กรุณาลองโหลดใหม่อีกครั้ง"
            action={<Button variant="outline" onClick={() => void reloadHistory()}>ลองใหม่</Button>}
          />
        ) : !learnerCertificates ? (
          <AdminLoadingState title="กำลังโหลดใบรับรอง" />
        ) : learnerCertificates.length === 0 ? (
          <AdminEmptyState icon={<Award aria-hidden />} title="ยังไม่มีใบรับรอง" description="ใบรับรองจะออกให้อัตโนมัติเมื่อผู้เรียนเรียนจบคอร์สครบทุกบทเรียน" />
        ) : (
          <Table className={adminStackedTableClass}>
            <TableHeader><TableRow><TableHead>คอร์ส</TableHead><TableHead>รหัส</TableHead><TableHead>ออกเมื่อ</TableHead><TableHead>สถานะ</TableHead><TableHead className="text-right">จัดการ</TableHead></TableRow></TableHeader>
            <TableBody>
              {learnerCertificates.map((certificate) => (
                <TableRow key={certificate.id}>
                  <TableCell className="font-medium max-md:col-span-2" data-label="คอร์ส">{certificate.courseTitle}</TableCell>
                  <TableCell className="font-mono text-xs" data-label="รหัส">{certificate.certificateCode}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground" data-label="ออกเมื่อ">{formatDate(certificate.issuedAt)}</TableCell>
                  <TableCell data-label="สถานะ">
                    <div className="flex flex-col items-start gap-1">
                      <AdminStatusBadge tone={certificate.revokedAt ? 'danger' : 'success'}>{certificate.revokedAt ? 'ถูกเพิกถอน' : 'ใช้งานได้'}</AdminStatusBadge>
                      {certificate.revokedReason ? <span className="text-xs text-muted-foreground">{certificate.revokedReason}</span> : null}
                    </div>
                  </TableCell>
                  <TableCell className="max-md:col-span-2" data-label="จัดการ">
                    <div className="flex items-center justify-end gap-1.5 max-md:justify-start">
                      <Button asChild variant="ghost" size="icon-sm">
                        <a href={`/certificate/${certificate.certificateCode}`} target="_blank" rel="noopener noreferrer" aria-label={`เปิดหน้าใบรับรอง ${certificate.certificateCode}`}>
                          <ExternalLink aria-hidden />
                        </a>
                      </Button>
                      {certificate.revokedAt ? (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={restoringCertId === certificate.id}
                          onClick={() => void handleRestoreCertificate(certificate)}
                        >
                          <RotateCcw data-icon="inline-start" aria-hidden />
                          {restoringCertId === certificate.id ? 'กำลังกู้คืน' : 'กู้คืน'}{' '}
                          <span className="sr-only">ใบรับรอง {certificate.certificateCode}</span>
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setRevokeCertReason('');
                            setRevokeCertError('');
                            setRevokeCertTarget(certificate);
                          }}
                        >
                          <ShieldAlert data-icon="inline-start" aria-hidden />
                          เพิกถอน{' '}
                          <span className="sr-only">ใบรับรอง {certificate.certificateCode}</span>
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </AdminSection>

      <Dialog open={addCourseOpen} onOpenChange={setAddCourseOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>เพิ่มคอร์สให้ผู้เรียน</DialogTitle>
            <DialogDescription>
              เลือกคอร์สที่ต้องการมอบสิทธิ์เข้าเรียนโดยผู้ดูแล ({availableCourses.length.toLocaleString('th-TH')} คอร์สที่เพิ่มได้)
            </DialogDescription>
          </DialogHeader>
          <InputGroup>
            <InputGroupAddon><Search aria-hidden /></InputGroupAddon>
            <InputGroupInput
              value={searchAvailable}
              onChange={(event) => setSearchAvailable(event.target.value)}
              placeholder="ค้นหาคอร์สที่เพิ่มได้"
              aria-label="ค้นหาคอร์สที่เพิ่มได้"
            />
          </InputGroup>
          <div className="max-h-80 overflow-y-auto rounded-xl border border-border">
            {filteredAvailable.length > 0 ? (
              filteredAvailable.map((course) => (
                <div key={course.id} className="flex items-center justify-between gap-3 border-b border-border px-3 py-3 last:border-0">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">{course.title}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{formatPrice(course.price)}</div>
                  </div>
                  <Button
                    size="sm"
                    disabled={Boolean(enrollingCourseId)}
                    onClick={() => {
                      setAddCourseOpen(false);
                      setGrantError('');
                      setGrantTarget(course);
                    }}
                  >
                    <Plus data-icon="inline-start" aria-hidden />
                    เพิ่มสิทธิ์
                  </Button>
                </div>
              ))
            ) : (
              <div className="p-6 text-center text-sm text-muted-foreground">ไม่มีคอร์สที่สามารถเพิ่มได้</div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddCourseOpen(false)}>ปิด</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AdminConfirmActionDialog
        open={Boolean(grantTarget)}
        destructive={false}
        title="ยืนยันการเพิ่มสิทธิ์เข้าเรียน"
        description="ผู้ดูแลระบบกำลังมอบสิทธิ์เข้าเรียนคอร์สนี้ให้ผู้เรียนโดยตรง (ไม่ต้องผ่านการชำระเงิน) ระบบจะบันทึกประวัติการมอบสิทธิ์ไว้"
        target={grantTarget ? `${grantTarget.title} · ${formatPrice(grantTarget.price)}` : undefined}
        confirmLabel="ยืนยันเพิ่มสิทธิ์"
        pending={Boolean(enrollingCourseId && grantTarget && enrollingCourseId === grantTarget.id)}
        pendingLabel="กำลังเพิ่มสิทธิ์"
        error={grantError || undefined}
        onConfirm={() => { if (grantTarget) void handleEnroll(grantTarget); }}
        onOpenChange={(open) => { if (!open) { setGrantTarget(null); setGrantError(''); } }}
      />
      <AdminConfirmActionDialog
        open={Boolean(restoreTarget)}
        destructive={false}
        title="ยืนยันการคืนสิทธิ์เรียน"
        description="ผู้เรียนจะกลับมามีสิทธิ์เข้าเรียนคอร์สนี้ได้ทันที โดยยังคงความคืบหน้าและประวัติการเรียนเดิมไว้ทั้งหมด"
        target={restoreTarget?.courseTitle || 'คอร์สที่ไม่ระบุชื่อ'}
        confirmLabel="ยืนยันคืนสิทธิ์"
        pending={Boolean(enrollingCourseId && restoreTarget?.courseId && enrollingCourseId === restoreTarget.courseId)}
        pendingLabel="กำลังคืนสิทธิ์"
        error={restoreError || undefined}
        onConfirm={() => { if (restoreTarget) void handleRestore(restoreTarget); }}
        onOpenChange={(open) => { if (!open) { setRestoreTarget(null); setRestoreError(''); } }}
      />
      <AdminConfirmActionDialog
        open={Boolean(deleteTarget)}
        title="ถอนสิทธิ์เรียน"
        description="ผู้เรียนจะเข้าเรียนคอร์สนี้ไม่ได้จนกว่าผู้ดูแลจะคืนสิทธิ์ การชำระเงินเดิมจะไม่คืนสิทธิ์ให้เอง ความคืบหน้าและใบรับรองยังเก็บไว้"
        target={deleteTarget?.courseTitle || 'คอร์สที่ไม่ระบุชื่อ'}
        confirmLabel="ถอนสิทธิ์"
        pending={deleting}
        pendingLabel="กำลังถอนสิทธิ์"
        error={deleteError || undefined}
        onConfirm={() => void handleUnenroll()}
        onOpenChange={(open) => { if (!open) { setDeleteTarget(null); setDeleteError(''); } }}
      />
      <AdminConfirmActionDialog
        open={lifecycleConfirm}
        title={lifecycleDeactivationDialog.title}
        description={lifecycleDeactivationDialog.message}
        target={user.name || user.email}
        confirmLabel={lifecycleDeactivationDialog.confirmText}
        pending={updatingLifecycle}
        pendingLabel="กำลังปิดใช้งาน"
        onConfirm={() => void executeLifecycleAction('deactivate')}
        onOpenChange={setLifecycleConfirm}
      />
      <Dialog
        open={Boolean(revokeCertTarget)}
        onOpenChange={(open) => {
          if (!open && !revokingCert) {
            setRevokeCertTarget(null);
            setRevokeCertReason('');
            setRevokeCertError('');
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>เพิกถอนใบรับรอง</DialogTitle>
            <DialogDescription>
              {revokeCertTarget ? `ระบุเหตุผลการเพิกถอนใบรับรอง ${revokeCertTarget.certificateCode} (${revokeCertTarget.courseTitle}) หน้าตรวจสอบสาธารณะจะแสดงสถานะถูกเพิกถอน` : 'ระบุเหตุผลการเพิกถอนใบรับรอง'}
            </DialogDescription>
          </DialogHeader>
          {revokeCertError ? <Alert variant="destructive"><AlertTitle>เพิกถอนไม่สำเร็จ</AlertTitle><AlertDescription>{revokeCertError}</AlertDescription></Alert> : null}
          <Field data-invalid={Boolean(revokeCertReason.length > 0 && !revokeCertReason.trim())}>
            <FieldLabel htmlFor="revoke-certificate-reason">เหตุผลการเพิกถอน</FieldLabel>
            <Textarea
              id="revoke-certificate-reason"
              value={revokeCertReason}
              onChange={(event) => {
                setRevokeCertReason(event.target.value);
                if (revokeCertError) setRevokeCertError('');
              }}
              rows={3}
              required
              placeholder="เช่น ออกให้ผิดพลาด หรือมีการคืนเงินและยกเลิกสิทธิ์"
            />
            <FieldDescription>จำเป็นต้องระบุเหตุผลก่อนยืนยัน เพื่อเก็บไว้ในบันทึกการตรวจสอบ</FieldDescription>
            {revokeCertReason.length > 0 && !revokeCertReason.trim() ? <FieldError>เหตุผลต้องไม่เป็นช่องว่าง</FieldError> : null}
          </Field>
          <DialogFooter>
            <Button variant="outline" disabled={revokingCert} onClick={() => setRevokeCertTarget(null)}>ยกเลิก</Button>
            <Button variant="destructive" disabled={revokingCert || !revokeCertReason.trim()} onClick={() => void handleRevokeCertificate()}>
              {revokingCert ? <AdminPendingLabel>กำลังเพิกถอน</AdminPendingLabel> : 'ยืนยันการเพิกถอน'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
