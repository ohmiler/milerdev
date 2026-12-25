/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  signIn: vi.fn(),
  signOut: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  pathname: '/dashboard/certificates',
  params: { slug: 'typescript-mastery' } as Record<string, string>,
  searchParams: new URLSearchParams(),
  getPurchaseContext: vi.fn(),
  requireMember: vi.fn(),
  getDashboardLearning: vi.fn(),
  getLearningPathCourses: vi.fn(),
  readNavbarSession: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('@/lib/auth-client', () => ({
  signIn: mocks.signIn,
  signOut: mocks.signOut,
  useSession: () => ({ data: null, status: 'unauthenticated' }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace, refresh: mocks.refresh }),
  usePathname: () => mocks.pathname,
  useParams: () => mocks.params,
  useSearchParams: () => mocks.searchParams,
}));

vi.mock('sonner', () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

vi.mock('@/lib/courses/purchase-context', () => ({
  getPurchaseContext: mocks.getPurchaseContext,
}));

vi.mock('@/lib/auth/member-access', () => ({
  requireMember: mocks.requireMember,
}));

vi.mock('@/lib/learning/dashboard', () => ({
  getDashboardLearning: mocks.getDashboardLearning,
}));

vi.mock('@/lib/learning/path-courses', () => ({
  getLearningPathCourses: mocks.getLearningPathCourses,
}));

vi.mock('@/lib/navbar-session', () => ({
  readNavbarSession: mocks.readNavbarSession,
}));

vi.mock('@/components/layout/Navbar', () => ({
  default: () => <div data-layout="navbar" />,
}));

vi.mock('@/components/layout/Footer', () => ({
  default: () => <div data-layout="footer" />,
}));

import LoginForm from '@/components/auth/LoginForm';
import RegisterForm from '@/components/auth/RegisterForm';
import ForgotPasswordForm from '@/components/auth/ForgotPasswordForm';
import ResetPasswordForm from '@/components/auth/ResetPasswordForm';
import VerifyEmailForm from '@/components/auth/VerifyEmailForm';
import VerifyEmailPage from '@/app/verify-email/page';
import PasswordSettingsForm from '@/components/settings/PasswordSettingsForm';
import ProfileForm from '@/app/profile/ProfileForm';
import ProfileLoading from '@/app/profile/loading';
import DashboardPage from '@/app/dashboard/page';
import DashboardError from '@/app/dashboard/error';
import CertificatesLoading from '@/app/dashboard/certificates/loading';
import PaymentsLoading from '@/app/dashboard/payments/loading';
import CertificateCollection from '@/app/dashboard/certificates/CertificateCollection';
import PaymentHistory from '@/app/dashboard/payments/PaymentHistory';
import AccountTabs from '@/components/account/AccountTabs';
import LearnerAccountShell from '@/components/account/LearnerAccountShell';
import LearnError from '@/app/courses/[slug]/learn/error';
import LearnLoading from '@/app/courses/[slug]/learn/[lessonId]/loading';
import BundleLoading from '@/app/bundles/[slug]/(detail)/loading';
import CertificateLoading from '@/app/certificate/[code]/loading';
import { resolveSafeAuthReturn } from '@/lib/auth/safe-auth-return';
import { paymentRecord } from '../fixtures/payment-record';

const returnTo = resolveSafeAuthReturn('/dashboard').pathname;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pathname = '/dashboard/certificates';
  mocks.params = { slug: 'typescript-mastery' };
  mocks.searchParams = new URLSearchParams();
  mocks.getPurchaseContext.mockResolvedValue(null);
  mocks.getLearningPathCourses.mockResolvedValue([]);
  mocks.readNavbarSession.mockResolvedValue(null);
  window.history.replaceState(null, '', '/verify-email');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('W2.3b Auth flows polish', () => {
  it('validates LoginForm inline in Thai, focuses first invalid input, sets email hints, and links privacy visibly', () => {
    const { container } = render(
      <LoginForm returnTo={returnTo} registerHref="/register" forgotPasswordHref="/forgot-password" />,
    );

    const form = container.querySelector('form')!;
    const emailInput = screen.getByLabelText('อีเมล') as HTMLInputElement;
    const passwordInput = screen.getByLabelText('รหัสผ่าน') as HTMLInputElement;

    expect(form.noValidate).toBe(true);
    expect(emailInput.getAttribute('inputmode')).toBe('email');
    expect(emailInput.getAttribute('spellcheck')).toBe('false');

    fireEvent.submit(form);

    expect(mocks.signIn).not.toHaveBeenCalled();
    expect(screen.getByText('กรุณากรอกอีเมล')).toBeTruthy();
    expect(screen.getByText('กรุณากรอกรหัสผ่าน')).toBeTruthy();
    expect(emailInput.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(emailInput);

    fireEvent.change(emailInput, { target: { value: 'member@example.com' } });
    fireEvent.submit(form);
    expect(document.activeElement).toBe(passwordInput);
    expect(passwordInput.getAttribute('aria-invalid')).toBe('true');

    const privacyLink = screen.getByRole('link', { name: 'นโยบายความเป็นส่วนตัว' });
    expect(privacyLink.getAttribute('href')).toBe('/privacy');
    expect(privacyLink.className).toContain('text-link');
    expect(privacyLink.className).toContain('underline');
    expect(privacyLink.className).toContain('underline-offset-4');
  });

  it('shows pending spinner and disables LoginForm Google button while OAuth sign-in is in flight', async () => {
    let resolveSignIn!: (value: unknown) => void;
    mocks.signIn.mockImplementation(() => new Promise((resolve) => { resolveSignIn = resolve; }));

    render(
      <LoginForm returnTo={returnTo} registerHref="/register" forgotPasswordHref="/forgot-password" />,
    );

    const googleButton = screen.getByRole('button', { name: /เข้าสู่ระบบด้วย Google/ }) as HTMLButtonElement;
    fireEvent.click(googleButton);

    expect(googleButton.disabled).toBe(true);
    expect(googleButton.getAttribute('aria-busy')).toBe('true');
    expect(googleButton.textContent).toContain('กำลังเชื่อมต่อ Google...');
    expect(googleButton.querySelector('[role="status"], svg.animate-spin')).not.toBeNull();

    resolveSignIn({ error: 'AccessDenied' });
    await waitFor(() => expect(googleButton.disabled).toBe(false));
  });

  it('shows pending spinner on RegisterForm Google and email buttons and styles legal links visibly', async () => {
    let resolveFetch!: (value: unknown) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { resolveFetch = resolve; })));
    mocks.signIn.mockImplementation(() => new Promise(() => {}));

    render(
      <RegisterForm returnTo={returnTo} loginHref="/login" forgotPasswordHref="/forgot-password" />,
    );

    const emailInput = screen.getByLabelText('อีเมล') as HTMLInputElement;
    expect(emailInput.getAttribute('inputmode')).toBe('email');
    expect(emailInput.getAttribute('spellcheck')).toBe('false');

    for (const label of ['ข้อกำหนดการใช้งาน', 'นโยบายความเป็นส่วนตัว']) {
      const link = screen.getByRole('link', { name: label });
      expect(link.className).toContain('text-link');
      expect(link.className).toContain('underline');
      expect(link.className).toContain('underline-offset-4');
    }

    fireEvent.change(emailInput, { target: { value: 'member@example.com' } });
    const submitButton = screen.getByRole('button', { name: 'ส่งลิงก์ยืนยันอีเมล' }) as HTMLButtonElement;
    fireEvent.click(submitButton);

    expect(submitButton.disabled).toBe(true);
    expect(submitButton.getAttribute('aria-busy')).toBe('true');
    expect(submitButton.querySelector('svg.animate-spin')).not.toBeNull();

    resolveFetch({ ok: true, json: async () => ({ retryAfterSeconds: 60 }) });
    await screen.findByText('ตรวจอีเมลของคุณ');
  });

  it('renders ForgotPasswordForm and ResetPasswordForm errors in destructive FieldError slots', () => {
    render(<ForgotPasswordForm returnTo={returnTo} loginHref="/login" />);
    const forgotEmail = screen.getByLabelText('อีเมล') as HTMLInputElement;
    expect(forgotEmail.getAttribute('inputmode')).toBe('email');
    expect(forgotEmail.getAttribute('spellcheck')).toBe('false');
    fireEvent.submit(forgotEmail.closest('form')!);
    const forgotError = document.getElementById('forgot-email-error');
    expect(forgotError?.getAttribute('data-slot')).toBe('field-error');
    expect(forgotError?.getAttribute('role')).toBe('alert');

    cleanup();

    window.history.replaceState(null, '', `/reset-password#token=${'a'.repeat(64)}`);
    render(
      <ResetPasswordForm
        forgotPasswordHref="/forgot-password"
        loginHref="/login"
        successLoginHref="/login?reason=password-reset"
      />,
    );
    const resetPassword = screen.getByLabelText('รหัสผ่านใหม่');
    fireEvent.change(resetPassword, { target: { value: 'short' } });
    fireEvent.submit(resetPassword.closest('form')!);
    const resetError = document.getElementById('reset-password-error');
    expect(resetError?.getAttribute('data-slot')).toBe('field-error');
    expect(resetError?.getAttribute('role')).toBe('alert');
  });

  it('upgrades VerifyEmailForm with confirm-password visibility toggle, inline validation, and /verify-email PurchaseSummary', async () => {
    const token = 'a'.repeat(64);
    window.history.replaceState(null, '', `/verify-email#token=${token}`);

    render(<VerifyEmailForm registerHref="/register" loginHref="/login" />);

    const passwordInput = screen.getByLabelText('รหัสผ่าน', { exact: true }) as HTMLInputElement;
    const confirmInput = screen.getByLabelText('ยืนยันรหัสผ่าน') as HTMLInputElement;
    expect(confirmInput.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: 'แสดงรหัสผ่านยืนยัน' }));
    expect(confirmInput.type).toBe('text');
    expect(passwordInput.type).toBe('password');

    fireEvent.submit(confirmInput.closest('form')!);
    const nameInput = screen.getByLabelText('ชื่อ-นามสกุล');
    expect(document.activeElement).toBe(nameInput);
    expect(document.getElementById('verify-name-error')?.getAttribute('data-slot')).toBe('field-error');

    mocks.getPurchaseContext.mockResolvedValueOnce({
      kind: 'course',
      title: 'TypeScript Mastery',
      detail: 'คอร์สเรียนออนไลน์',
      priceFormatted: '฿1,990',
      compareFormatted: null,
      promotionName: null,
      coverUrls: [],
    });

    const pageElement = await VerifyEmailPage({
      searchParams: Promise.resolve({ callbackUrl: '/courses/typescript-mastery' }),
    });
    const html = renderToStaticMarkup(pageElement);
    expect(html).toContain('aria-label="รายการที่กำลังซื้อ"');
    expect(html).toContain('TypeScript Mastery');
    expect(html).toContain('max-w-2xl');
  });
});

describe('W2.3b Account settings and profile polish', () => {
  it('shows session-revocation notice before submit, toggles confirm password, and focuses first invalid field on submit', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(<PasswordSettingsForm hasPassword />);
    fireEvent.click(screen.getByRole('button', { name: /เปลี่ยนรหัสผ่าน/ }));

    expect(screen.getByText(/ระบบจะออกจากระบบทุกอุปกรณ์/)).toBeTruthy();

    const submitButton = screen.getAllByRole('button', { name: 'เปลี่ยนรหัสผ่าน' })
      .find((button) => button.getAttribute('type') === 'submit') as HTMLButtonElement;
    expect(submitButton.disabled).toBe(false);

    const confirmInput = screen.getByLabelText('ยืนยันรหัสผ่านใหม่') as HTMLInputElement;
    expect(confirmInput.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'แสดงรหัสผ่านยืนยัน' }));
    expect(confirmInput.type).toBe('text');

    fireEvent.click(submitButton);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByLabelText('รหัสผ่านปัจจุบัน'));
    expect(screen.getByText('กรุณากรอกรหัสผ่านปัจจุบัน')).toBeTruthy();
  });

  it('adds name="name" and renders immutable email as a clean read-only fact on ProfileForm', () => {
    const { container } = render(
      <ProfileForm user={{ name: 'สมชาย', email: 'somchai@example.com' }} />,
    );

    const nameInput = screen.getByLabelText('ชื่อ') as HTMLInputElement;
    expect(nameInput.getAttribute('name')).toBe('name');

    const emailFact = container.querySelector('#profile-email');
    expect(emailFact?.tagName).toBe('P');
    expect(emailFact?.textContent).toBe('somchai@example.com');
    expect(container.querySelector('input[type="email"]')).toBeNull();

    const loadingHtml = renderToStaticMarkup(<ProfileLoading />);
    expect(loadingHtml).toContain('size-10');
    expect(loadingHtml).not.toContain('size-24');
  });
});

describe('W2.3b Dashboard, Certificates, Payments, Shell, and Error/Loading ergonomics', () => {
  it('maps revoked certificate badge to destructive, separates resume lesson title, restrains secondary CTAs, and collapses single-course notice', async () => {
    mocks.requireMember.mockResolvedValueOnce({ id: 'member-1', name: 'ไมเลอร์' });
    mocks.getDashboardLearning.mockResolvedValueOnce({
      summary: { courseCount: 1, activeCourseCount: 0, completedCourseCount: 1, activeCertificateCount: 0, paymentCount: 1 },
      primary: {
        enrollment: 'completed',
        course: { title: 'TypeScript', slug: 'typescript', thumbnailUrl: null },
        progress: { completedLessons: 5, totalLessons: 5, percent: 100 },
        continuation: 'review',
        certificate: 'revoked',
        status: { label: 'เรียนจบแล้ว · ใบรับรองถูกเพิกถอน', description: 'ใบรับรองรายการนี้ถูกเพิกถอนแล้ว' },
        action: { kind: 'view-certificates', label: 'ดูสถานะใบรับรอง', href: '/dashboard/certificates' },
      },
      remaining: [],
    });

    const revokedHtml = renderToStaticMarkup(await DashboardPage());
    expect(revokedHtml).toMatch(/data-slot="badge"[^>]*data-variant="destructive"[^>]*>เรียนจบแล้ว · ใบรับรองถูกเพิกถอน/);
    expect(revokedHtml).not.toContain('คอร์สที่ลงทะเบียนทั้งหมดแสดงอยู่ด้านบนแล้ว');

    mocks.requireMember.mockResolvedValueOnce({ id: 'member-1', name: 'ไมเลอร์' });
    mocks.getDashboardLearning.mockResolvedValueOnce({
      summary: { courseCount: 2, activeCourseCount: 2, completedCourseCount: 0, activeCertificateCount: 0, paymentCount: 2 },
      primary: {
        enrollment: 'active',
        course: { title: 'Next.js', slug: 'nextjs', thumbnailUrl: null },
        progress: { completedLessons: 2, totalLessons: 8, percent: 25 },
        continuation: 'resume',
        certificate: 'not_eligible',
        status: { label: 'กำลังเรียน · 2/8 บท', description: 'กลับมาเรียนต่อได้' },
        action: { kind: 'resume', label: 'เรียนต่อ: Server Actions และ Caching ขั้นสูง', href: '/courses/nextjs/learn' },
      },
      remaining: [
        {
          enrollment: 'active',
          course: { title: 'React', slug: 'react', thumbnailUrl: null },
          progress: { completedLessons: 1, totalLessons: 5, percent: 20 },
          continuation: 'resume',
          certificate: 'not_eligible',
          status: { label: 'กำลังเรียน · 1/5 บท', description: '' },
          action: { kind: 'resume', label: 'เรียนต่อ: State และ Effects', href: '/courses/react/learn' },
        },
      ],
    });

    const activeHtml = renderToStaticMarkup(await DashboardPage());
    expect(activeHtml).toContain('เรียนต่อ: Server Actions และ Caching ขั้นสูง');
    const heroCta = activeHtml.match(/<a[^>]*href="\/courses\/nextjs\/learn"[^>]*>.*?<\/a>/)?.[0] ?? '';
    expect(heroCta).toContain('min-h-11');
    expect(heroCta).not.toContain('Server Actions');

    const secondaryCta = activeHtml.match(/<a[^>]*href="\/courses\/react\/learn"[^>]*>.*?<\/a>/)?.[0] ?? '';
    expect(secondaryCta).toContain('data-variant="secondary"');
    expect(secondaryCta).toContain('min-h-10');
    expect(secondaryCta).not.toContain('data-variant="default"');
  });

  it('renders CertificateCollection from SSR initialData without client fetch flash, hides zero counts, shows recipientName, and supports Web Share', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { share: shareMock, clipboard: { writeText: writeTextMock } });

    render(
      <CertificateCollection
        initialData={{
          summary: { activeCount: 1, revokedCount: 0, missingCount: 0, hasEnrollment: true },
          items: [
            {
              kind: 'active',
              code: 'CERT-SSR-001',
              recipientName: 'สมหญิง พัฒนาเว็บ',
              courseTitle: 'Next.js Production',
              courseSlug: 'nextjs-production',
              completedAt: '2026-08-01T00:00:00.000Z',
              issuedAt: '2026-08-01T00:00:00.000Z',
            },
          ],
        }}
      />,
    );

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText('Next.js Production')).toBeTruthy();
    expect(screen.getByText('สมหญิง พัฒนาเว็บ')).toBeTruthy();
    expect(screen.getByText('1 ใช้งานได้')).toBeTruthy();
    expect(screen.queryByText(/0 เพิกถอน/)).toBeNull();
    expect(screen.queryByText(/0 รอใบรับรอง/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /คัดลอกลิงก์ใบรับรอง/ }));
    await waitFor(() => expect(shareMock).toHaveBeenCalledTimes(1));
    expect(writeTextMock).not.toHaveBeenCalled();

    // Falls back to clipboard when Web Share rejects with non-AbortError
    shareMock.mockRejectedValueOnce(new Error('share unavailable'));
    fireEvent.click(screen.getByRole('button', { name: /คัดลอกลิงก์ใบรับรอง/ }));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledWith(expect.stringMatching(/\/certificate\/CERT-SSR-001$/)));
  });

  it('renders PaymentHistory from SSR initialData and displays status filter pills only when payments.length > 3', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const fourRecords = [
      paymentRecord({ id: 'pay-1', status: 'completed', amount: '990.00', itemTitle: 'คอร์ส A' }),
      paymentRecord({ id: 'pay-2', status: 'completed', amount: '1290.00', itemTitle: 'คอร์ส B' }),
      paymentRecord({ id: 'pay-3', status: 'pending', amount: '590.00', itemTitle: 'คอร์ส C' }),
      paymentRecord({ id: 'pay-4', status: 'failed', amount: '790.00', itemTitle: 'คอร์ส D' }),
    ];

    const { rerender } = render(<PaymentHistory initialData={fourRecords.slice(0, 3)} />);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'กรองตามสถานะการชำระเงิน' })).toBeNull();

    rerender(<PaymentHistory initialData={fourRecords} />);
    expect(screen.getByRole('group', { name: 'กรองตามสถานะการชำระเงิน' })).toBeTruthy();
    expect(screen.getByText('คอร์ส A')).toBeTruthy();
    expect(screen.getByText('คอร์ส D')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /ไม่สำเร็จ \/ คืนเงิน \(1\)/ }));
    expect(screen.queryByText('คอร์ส A')).toBeNull();
    expect(screen.getByText('คอร์ส D')).toBeTruthy();
  });

  it('adds aria-label to AccountTabs, min-h-11 + text-h1 to LearnerAccountShell, and renders localized error & loading boundaries', () => {
    const shellHtml = renderToStaticMarkup(
      <LearnerAccountShell current="dashboard" title="สวัสดี" description="รายละเอียด">
        <div>content</div>
      </LearnerAccountShell>,
    );
    expect(shellHtml).toContain('<nav aria-label="เมนูบัญชีสมาชิก"');
    expect(shellHtml).toContain('text-h1');
    expect(shellHtml).toContain('min-h-11');
    expect(shellHtml).toContain('data-account-tabs-fade="right"');

    const { container } = render(
      <AccountTabs label="เมนูบัญชีทดสอบ">
        <a href="/dashboard">การเรียน</a>
      </AccountTabs>,
    );
    expect(container.querySelector('nav')?.getAttribute('aria-label')).toBe('เมนูบัญชีทดสอบ');
    cleanup();

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const dashRetry = vi.fn();
    render(<DashboardError error={new Error('secret db string')} retry={dashRetry} />);
    expect(screen.queryByText(/secret db string/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่อีกครั้ง' }));
    expect(dashRetry).toHaveBeenCalledTimes(1);
    cleanup();

    const learnRetry = vi.fn();
    render(<LearnError error={new Error('secret lesson detail')} retry={learnRetry} />);
    expect(screen.queryByText(/secret lesson detail/)).toBeNull();
    expect(screen.getAllByRole('link', { name: 'กลับหน้าคอร์ส' })[0].getAttribute('href')).toBe('/courses/typescript-mastery');
    fireEvent.click(screen.getByRole('button', { name: 'ลองโหลดบทเรียนอีกครั้ง' }));
    expect(learnRetry).toHaveBeenCalledTimes(1);
    cleanup();

    // Child loading skeletons keep their own title/tab instead of DashboardLoading's "ภาพรวมการเรียน"
    const certLoadingHtml = renderToStaticMarkup(<CertificatesLoading />);
    const payLoadingHtml = renderToStaticMarkup(<PaymentsLoading />);
    expect(certLoadingHtml).toContain('ใบรับรองของฉัน');
    expect(certLoadingHtml).not.toContain('ภาพรวมการเรียน');
    expect(payLoadingHtml).toContain('ประวัติการชำระเงิน');
    expect(payLoadingHtml).not.toContain('ภาพรวมการเรียน');

    // ADR 0006 Amendment: LearnLoading renders rich content skeleton above completion skeleton
    const learnLoadingHtml = renderToStaticMarkup(<LearnLoading />);
    expect(learnLoadingHtml.indexOf('data-learning-loading="rich-content"'))
      .toBeLessThan(learnLoadingHtml.indexOf('data-learning-loading="completion"'));

    // Dedicated BundleDetailSkeleton and CertificateRouteSkeleton
    const bundleLoadingHtml = renderToStaticMarkup(<BundleLoading />);
    const certificateLoadingHtml = renderToStaticMarkup(<CertificateLoading />);
    expect(bundleLoadingHtml).toContain('กำลังโหลดชุดคอร์ส');
    expect(bundleLoadingHtml).toContain('lg:grid-cols-[minmax(0,1fr)_23rem]');
    expect(certificateLoadingHtml).toContain('กำลังตรวจสอบใบรับรอง');
    expect(certificateLoadingHtml).toContain('lg:grid-cols-[minmax(0,1fr)_22rem]');
  });
});
