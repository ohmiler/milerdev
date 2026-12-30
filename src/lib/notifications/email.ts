import type { Transporter } from 'nodemailer';
import { Resend, type ErrorResponse } from 'resend';
import { CONTACT_EMAIL } from '@/lib/content/contact';
import { logError, logEvent } from '@/lib/error-handler';
import type { SafeAuthReturnPath } from '@/lib/auth/safe-auth-return';

// =====================
// EMAIL PROVIDER (Resend for production, nodemailer for local)
// =====================
let _resend: Resend | null = null;
let _resendApiKey: string | null = null;
let _transporter: Transporter | null = null;

function getResend(): Resend | null {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) return null;
    if (!_resend || _resendApiKey !== apiKey) {
        _resend = new Resend(apiKey);
        _resendApiKey = apiKey;
    }
    return _resend;
}

async function loadNodemailer(): Promise<typeof import('nodemailer') | null> {
    // Production Cloudflare Workers send via Resend HTTP API; nodemailer requires Node TCP sockets.
    if (typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers') {
        return null;
    }
    if (process.env.NODE_ENV === 'test') {
        return import('nodemailer');
    }
    const moduleName = ['node', 'mailer'].join('');
    return (await import(/* webpackIgnore: true */ /* @vite-ignore */ moduleName)) as typeof import('nodemailer');
}

async function getTransporter(): Promise<Transporter | null> {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
    if (!_transporter) {
        const mod = await loadNodemailer();
        if (!mod) return null;
        const nodemailer = mod.default;
        _transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST || 'smtp.gmail.com',
            port: parseInt(process.env.SMTP_PORT || '587'),
            secure: process.env.SMTP_SECURE === 'true',
            auth: {
                user: process.env.SMTP_USER,
                pass: process.env.SMTP_PASS,
            },
        });
    }
    return _transporter;
}

function getEmailFrom(): string {
    return process.env.SMTP_FROM || 'MilerDev <noreply@milerdev.com>';
}

function getAppUrl(): string {
    return process.env.NEXT_PUBLIC_APP_URL || 'https://milerdev.com';
}

// The site's `Wordmark` as a picture, because mail apps drop SVG. Its ground is the header's own black, so the white
// letters stay readable when a mail app recolours the header. Mails already sent keep pointing at this address.
function getWordmarkUrl(): string {
    return `${getAppUrl()}/images/brand/wordmark-on-black.png`;
}

// MilerDev Design System v2 tokens (docs/design/system.md): mail apps have no CSS variables.
const COLORS = {
    navy: '#05070b',
    onNavy: '#ffffff',
    onNavyMuted: '#cbd5e1',
    cyan: '#00abff',
    primary: '#0062cc',
    link: '#005cc5',
    canvas: '#f6f8fb',
    card: '#ffffff',
    border: '#e2e8f0',
    ink: '#0f172a',
    secondary: '#475569',
    successInk: '#047857',
    successBg: '#ecfdf5',
    dangerCta: '#be123c',
    dangerInk: '#9f1239',
    dangerBg: '#fff1f2',
    infoInk: '#0369a1',
    infoBg: '#f0f9ff',
} as const;

const FONT_STACK = "'IBM Plex Sans Thai','Segoe UI',Tahoma,Geneva,Verdana,sans-serif";
const MONO_STACK = "ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Liberation Mono',monospace";

// Every value that comes from a person (a name, a course title, an id) is escaped before it is
// put into a template: names reach these emails from sign-up forms and from Stripe Checkout.
function escapeHtml(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function formatThbAmount(amount: number): string {
    if (!Number.isFinite(amount)) return '฿0';
    return Number.isInteger(amount)
        ? `฿${amount.toLocaleString('th-TH')}`
        : `฿${amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function statusPill(text: string, color: string = COLORS.successInk, bg: string = COLORS.successBg): string {
    return `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${bg};color:${color};font-size:13px;font-weight:600;line-height:1.4;">${text}</span>`;
}

// =====================
// BASE EMAIL LAYOUT
// =====================
function emailLayout(content: string, preheader?: string): string {
    const appUrl = getAppUrl();
    const wordmarkUrl = getWordmarkUrl();
    const preheaderBlock = preheader
        ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${COLORS.canvas};">${escapeHtml(preheader)}${'&zwnj;&nbsp;'.repeat(24)}</div>`
        : '';

    return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background:${COLORS.canvas};font-family:${FONT_STACK};color:${COLORS.ink};-webkit-font-smoothing:antialiased;">
  ${preheaderBlock}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.canvas};padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
          <!-- Header -->
          <tr>
            <td bgcolor="${COLORS.navy}" style="background:${COLORS.navy};border-bottom:3px solid ${COLORS.cyan};border-radius:16px 16px 0 0;padding:30px 24px 24px;text-align:center;">
              <img src="${wordmarkUrl}" alt="MilerDev" width="180" height="26" style="display:inline-block;border:0;color:${COLORS.onNavy};font-size:20px;font-weight:700;line-height:26px;vertical-align:middle;" />
              <div style="color:${COLORS.onNavyMuted};font-size:13px;line-height:1.5;margin-top:12px;">คอร์สเขียนโปรแกรมออนไลน์ภาษาไทย</div>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="background:${COLORS.card};padding:32px 28px;border-left:1px solid ${COLORS.border};border-right:1px solid ${COLORS.border};border-bottom:1px solid ${COLORS.border};border-radius:0 0 16px 16px;">
              ${content}
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="text-align:center;padding:24px 16px 8px;color:${COLORS.secondary};font-size:13px;line-height:1.6;">
              <p style="margin:0 0 6px;">&copy; ${new Date().getFullYear()} MilerDev. All rights reserved.</p>
              <p style="margin:0;">
                <a href="${appUrl}" style="color:${COLORS.link};text-decoration:none;font-weight:500;">milerdev.com</a>
                &nbsp;&middot;&nbsp;
                <a href="${appUrl}/contact" style="color:${COLORS.link};text-decoration:none;font-weight:500;">ติดต่อเรา</a>
                &nbsp;&middot;&nbsp;
                <a href="mailto:${CONTACT_EMAIL}" style="color:${COLORS.secondary};text-decoration:none;">${CONTACT_EMAIL}</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function button(text: string, url: string, color: string = COLORS.primary): string {
    return `<a href="${url}" style="display:inline-block;padding:13px 28px;background:${color};color:#ffffff;text-decoration:none;border-radius:10px;font-weight:600;font-size:15px;line-height:1.4;margin:4px 0;">${text}</a>`;
}

function secondaryLink(text: string, url: string): string {
    return `<a href="${url}" style="color:${COLORS.link};text-decoration:none;font-weight:600;font-size:14px;">${text}</a>`;
}

function infoBox(rows: { label: string; value: string }[]): string {
    const items = rows.map((r, index) => {
        const border = index < rows.length - 1 ? `border-bottom:1px solid ${COLORS.border};` : '';
        return `<tr><td style="padding:11px 14px;color:${COLORS.secondary};font-size:14px;${border}width:36%;vertical-align:top;">${r.label}</td><td style="padding:11px 14px;font-weight:600;color:${COLORS.ink};font-size:14px;${border}vertical-align:top;">${r.value}</td></tr>`;
    }).join('');
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;background:${COLORS.canvas};border:1px solid ${COLORS.border};border-radius:12px;border-collapse:separate;border-spacing:0;margin:20px 0;">${items}</table>`;
}

function noticeBox(message: string, tone: 'info' | 'danger' = 'info'): string {
    const bg = tone === 'danger' ? COLORS.dangerBg : COLORS.infoBg;
    const ink = tone === 'danger' ? COLORS.dangerInk : COLORS.infoInk;
    return `<div style="background:${bg};border-radius:10px;padding:13px 16px;margin-top:20px;"><p style="color:${ink};font-size:13px;line-height:1.65;margin:0;">${message}</p></div>`;
}

// =====================
// SEND EMAIL HELPER
// =====================
function sanitizeEmailSubject(subject: string): string {
    return subject.replace(/[\r\n]+/g, ' ').trim();
}

type EmailKind = 'contact' | 'enrollment' | 'registration' | 'password_reset' | 'payment_confirmation' | 'certificate';

const RETRY_DELAY_MS = 1000;
const QUOTA_ERRORS: ReadonlySet<string> = new Set(['daily_quota_exceeded', 'monthly_quota_exceeded']);

/** Whether the same email may go through a moment later: a lost connection, too many at once, or a provider fault. */
function isTemporary({ name, statusCode }: ErrorResponse): boolean {
    if (QUOTA_ERRORS.has(name)) return false;
    if (statusCode === null) return name === 'application_error';
    return statusCode === 429 || statusCode >= 500;
}

/** One line for each email that nobody will get. The reason is a fixed label, never the provider's text. */
function logNotSent(kind: EmailKind, reason: string): void {
    logEvent(`email.not_sent.${kind}.${/^[a-z_]{1,40}$/.test(reason) ? reason : 'unknown'}`, 'error');
}

/** Resolves to false when the email was not sent. Callers must not tell anyone that it was. */
async function sendEmail(
    kind: EmailKind,
    to: string,
    subject: string,
    html: string,
    options?: { text?: string; replyTo?: string; priority?: 'high' | 'normal' },
): Promise<boolean> {
    const safeSubject = sanitizeEmailSubject(subject);
    const emailFrom = getEmailFrom();
    try {
        // Try Resend first (HTTP API — works on Cloudflare Workers)
        const resend = getResend();
        if (resend) {
            const email = {
                from: emailFrom,
                to,
                subject: safeSubject,
                html,
                ...(options?.text && { text: options.text }),
                ...(options?.replyTo && { replyTo: options.replyTo }),
                ...(options?.priority === 'high' && {
                    headers: {
                        'X-Priority': '1',
                        'X-MSMail-Priority': 'High',
                        'Importance': 'high',
                    },
                }),
            };
            // The key makes a second try safe: an email that did go out the first time is not sent again.
            const idempotencyKey = crypto.randomUUID();
            let result = await resend.emails.send(email, { idempotencyKey });
            if (result.error && isTemporary(result.error)) {
                logEvent('email.provider.retried', 'warn');
                await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
                result = await resend.emails.send(email, { idempotencyKey });
            }
            if (result.error) {
                logEvent('email.provider.rejected', 'warn');
                logNotSent(kind, result.error.name);
                return false;
            }
            logEvent('email.resend.sent');
            return true;
        }

        // Fallback to nodemailer (local dev)
        const transporter = await getTransporter();
        if (!transporter) {
            logNotSent(kind, 'no_provider');
            return false;
        }
        await transporter.sendMail({
            from: emailFrom,
            to,
            subject: safeSubject,
            html,
            ...(options?.text && { text: options.text }),
            ...(options?.replyTo && { replyTo: options.replyTo }),
            ...(options?.priority === 'high' && {
                priority: 'high',
                headers: {
                    'X-Priority': '1',
                    'X-MSMail-Priority': 'High',
                    'Importance': 'high',
                },
            }),
        });
        logEvent('email.smtp.sent');
        return true;
    } catch {
        // Provider errors can contain recipients, message bodies or tokens.
        logError(new Error('Email delivery failed'), { action: 'email.send.failed' });
        return false;
    }
}

// =====================
// CONTACT NOTIFICATION
// =====================
interface SendContactNotificationParams {
    name: string;
    email: string;
    subject: string;
    message: string;
    clientIP: string;
}

export async function sendContactNotification({
    name,
    email,
    subject,
    message,
    clientIP,
}: SendContactNotificationParams) {
    const adminEmail = process.env.CONTACT_EMAIL || CONTACT_EMAIL;
    const timestamp = new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' });

    const html = emailLayout(
        `
      <h2 style="color:${COLORS.ink};font-size:21px;line-height:1.35;margin:0 0 8px;font-weight:700;">ข้อความใหม่จากหน้าติดต่อ</h2>
      <p style="color:${COLORS.secondary};font-size:14px;line-height:1.7;margin:0 0 16px;">สามารถกดตอบกลับ (Reply) อีเมลฉบับนี้เพื่อติดต่อผู้ส่งได้โดยตรง</p>
      ${infoBox([
          { label: 'ชื่อผู้ส่ง', value: escapeHtml(name) },
          { label: 'อีเมล', value: `<a href="mailto:${escapeHtml(email)}" style="color:${COLORS.link};text-decoration:none;">${escapeHtml(email)}</a>` },
          { label: 'หัวข้อ', value: escapeHtml(subject) },
      ])}
      <div style="color:${COLORS.ink};font-size:15px;line-height:1.75;white-space:pre-wrap;margin:16px 0;padding:16px;background:${COLORS.canvas};border-radius:10px;border:1px solid ${COLORS.border};">${escapeHtml(message)}</div>
      <div style="border-top:1px solid ${COLORS.border};padding-top:14px;margin-top:20px;">
        <p style="color:${COLORS.secondary};font-size:13px;margin:0;">IP: ${escapeHtml(clientIP)} &middot; ${escapeHtml(timestamp)}</p>
      </div>
    `,
        `ข้อความใหม่จาก ${name}: ${subject}`,
    );

    const text = [
        'ข้อความใหม่จากหน้าติดต่อ MilerDev',
        `ชื่อผู้ส่ง: ${name}`,
        `อีเมล: ${email}`,
        `หัวข้อ: ${subject}`,
        '',
        message,
        '',
        `IP: ${clientIP} | ${timestamp}`,
    ].join('\n');

    return sendEmail('contact', adminEmail, `[Contact] ${subject}`, html, { text, replyTo: email });
}

// =====================
// INTERFACES
// =====================
interface SendEnrollmentEmailParams {
    email: string;
    name: string;
    courseName: string;
    courseSlug: string;
}

interface SendPaymentConfirmationParams {
    email: string;
    name: string;
    courseName: string;
    amount: number;
    paymentId: string;
}

interface SendPasswordResetEmailParams {
    email: string;
    name: string | null;
    resetToken: string;
    returnTo: SafeAuthReturnPath;
}

interface SendCertificateEmailParams {
    email: string;
    name: string;
    courseName: string;
    certificateCode: string;
}

// =====================
// EMAIL FUNCTIONS
// =====================

/**
 * Send enrollment confirmation email
 */
export async function sendEnrollmentEmail({
    email,
    name,
    courseName,
    courseSlug,
}: SendEnrollmentEmailParams) {
    const appUrl = getAppUrl();
    const learnUrl = `${appUrl}/courses/${encodeURIComponent(courseSlug)}/learn`;
    const dashboardUrl = `${appUrl}/dashboard`;

    const html = emailLayout(
        `
      <h2 style="color:${COLORS.ink};font-size:22px;line-height:1.35;margin:0 0 8px;font-weight:700;">เปิดสิทธิ์เข้าเรียนเรียบร้อยแล้ว</h2>
      <p style="color:${COLORS.secondary};font-size:15px;line-height:1.75;margin:0 0 16px;">
        สวัสดีครับ ${escapeHtml(name)} คุณสามารถเข้าเรียนได้ทันทีและกลับมาเรียนต่อได้ตลอดเวลา
      </p>
      ${infoBox([
          { label: 'คอร์สเรียน', value: escapeHtml(courseName) },
          { label: 'สถานะสิทธิ์เรียน', value: statusPill('พร้อมเรียน') },
      ])}
      <div style="text-align:center;margin:28px 0 16px;">
        ${button('เริ่มเรียนเลย', learnUrl)}
      </div>
      <p style="text-align:center;margin:0 0 20px;">
        ${secondaryLink('ดูคอร์สทั้งหมดในแดชบอร์ด', dashboardUrl)}
      </p>
      <p style="color:${COLORS.secondary};font-size:13px;line-height:1.65;margin:16px 0 0;border-top:1px solid ${COLORS.border};padding-top:16px;">
        ความคืบหน้าของทุกบทเรียนจะถูกบันทึกไว้ในบัญชีของคุณอัตโนมัติ
      </p>
    `,
        `พร้อมเรียนแล้ว: ${courseName}`,
    );

    const text = [
        `สวัสดีครับ ${name}`,
        '',
        `เปิดสิทธิ์เข้าเรียนเรียบร้อยแล้ว: ${courseName}`,
        `เริ่มเรียนเลย: ${learnUrl}`,
        `แดชบอร์ดของคุณ: ${dashboardUrl}`,
    ].join('\n');

    return sendEmail('enrollment', email, `พร้อมเรียนแล้ว: ${courseName} - MilerDev`, html, { text });
}

/**
 * Send email verification link before creating an account
 */
export async function sendRegistrationVerificationEmail({ email, token, returnTo }: {
    email: string; token: string; returnTo: SafeAuthReturnPath;
}) {
    const url = new URL('/verify-email', getAppUrl());
    url.searchParams.set('callbackUrl', returnTo);
    // Fragments do not reach HTTP access logs or Referer headers.
    url.hash = `token=${token}`;
    const rawUrl = url.toString();
    const htmlUrl = rawUrl.replaceAll('&', '&amp;');

    const html = emailLayout(
        `
      <h2 style="color:${COLORS.ink};font-size:22px;line-height:1.35;margin:0 0 8px;font-weight:700;">ยืนยันอีเมลเพื่อสมัครสมาชิก</h2>
      <p style="color:${COLORS.secondary};font-size:15px;line-height:1.75;margin:0 0 20px;">
        กดปุ่มด้านล่างเพื่อยืนยันอีเมล จากนั้นตั้งชื่อและรหัสผ่านของคุณเพื่อเริ่มใช้งานบัญชี MilerDev
      </p>
      <div style="text-align:center;margin:28px 0;">
        ${button('ยืนยันอีเมลและตั้งรหัสผ่าน', htmlUrl)}
      </div>
      ${noticeBox('ลิงก์นี้มีอายุ <strong>30 นาที</strong> และใช้งานได้เพียงครั้งเดียว หากคุณไม่ได้สมัครสมาชิก สามารถเพิกเฉยอีเมลนี้ได้ทันที ระบบยังไม่ได้สร้างบัญชีใด ๆ', 'info')}
    `,
        'เปิดลิงก์ภายใน 30 นาทีเพื่อยืนยันอีเมลและสร้างบัญชี MilerDev ของคุณ',
    );

    const text = [
        'ยืนยันอีเมลเพื่อสมัครสมาชิก MilerDev',
        '',
        'เปิดลิงก์ด้านล่างเพื่อตั้งชื่อและรหัสผ่านของคุณ (ลิงก์มีอายุ 30 นาทีและใช้ได้ครั้งเดียว):',
        rawUrl,
        '',
        'หากคุณไม่ได้สมัครสมาชิก ให้เพิกเฉยอีเมลนี้ ระบบยังไม่ได้สร้างบัญชีใด ๆ',
    ].join('\n');

    return sendEmail('registration', email, 'ยืนยันอีเมลเพื่อสมัครสมาชิก - MilerDev', html, { text });
}

/**
 * Send password reset email
 */
export async function sendPasswordResetEmail({
    email,
    name,
    resetToken,
    returnTo,
}: SendPasswordResetEmailParams) {
    const resetUrl = new URL('/reset-password', getAppUrl());
    if (returnTo) {
        resetUrl.searchParams.set('callbackUrl', returnTo);
    }
    // Fragments do not reach HTTP access logs or Referer headers.
    resetUrl.hash = `token=${encodeURIComponent(resetToken)}`;
    const rawUrl = resetUrl.toString();
    const htmlUrl = rawUrl.replaceAll('&', '&amp;');

    const html = emailLayout(
        `
      <h2 style="color:${COLORS.ink};font-size:22px;line-height:1.35;margin:0 0 8px;font-weight:700;">คำขอตั้งรหัสผ่านใหม่</h2>
      <p style="color:${COLORS.secondary};font-size:15px;line-height:1.75;margin:0 0 16px;">
        สวัสดีครับ ${escapeHtml(name || 'คุณ')} เราได้รับคำขอรีเซ็ตรหัสผ่านสำหรับบัญชี MilerDev ของคุณ
      </p>
      <p style="color:${COLORS.secondary};font-size:15px;line-height:1.75;margin:0 0 24px;">
        คลิกปุ่มด้านล่างเพื่อตั้งรหัสผ่านใหม่ ลิงก์นี้จะหมดอายุภายใน <strong>1 ชั่วโมง</strong>
      </p>
      <div style="text-align:center;margin:28px 0;">
        ${button('ตั้งรหัสผ่านใหม่', htmlUrl, COLORS.dangerCta)}
      </div>
      ${noticeBox('หากคุณไม่ได้ร้องขอการรีเซ็ตรหัสผ่าน กรุณาเพิกเฉยอีเมลนี้ รหัสผ่านของคุณจะไม่ถูกเปลี่ยนแปลง', 'danger')}
    `,
        'ลิงก์ตั้งรหัสผ่านใหม่สำหรับบัญชี MilerDev ของคุณ (หมดอายุใน 1 ชั่วโมง)',
    );

    const text = [
        `สวัสดีครับ ${name || 'คุณ'}`,
        '',
        'เราได้รับคำขอรีเซ็ตรหัสผ่านสำหรับบัญชี MilerDev ของคุณ',
        'เปิดลิงก์ด้านล่างเพื่อตั้งรหัสผ่านใหม่ (หมดอายุใน 1 ชั่วโมง):',
        rawUrl,
        '',
        'หากคุณไม่ได้ร้องขอการรีเซ็ตรหัสผ่าน กรุณาเพิกเฉยอีเมลนี้ รหัสผ่านของคุณจะไม่ถูกเปลี่ยนแปลง',
    ].join('\n');

    return sendEmail('password_reset', email, 'รีเซ็ตรหัสผ่าน - MilerDev', html, { text });
}

/**
 * Send payment confirmation email
 */
export async function sendPaymentConfirmation({
    email,
    name,
    courseName,
    amount,
    paymentId,
}: SendPaymentConfirmationParams) {
    const formattedAmount = formatThbAmount(amount);
    const appUrl = getAppUrl();
    const receiptUrl = `${appUrl}/dashboard/payments/${encodeURIComponent(paymentId)}`;
    const dashboardUrl = `${appUrl}/dashboard`;

    const html = emailLayout(
        `
      <h2 style="color:${COLORS.ink};font-size:22px;line-height:1.35;margin:0 0 8px;font-weight:700;">ยืนยันการชำระเงินสำเร็จ</h2>
      <p style="color:${COLORS.secondary};font-size:15px;line-height:1.75;margin:0 0 16px;">
        สวัสดีครับ ${escapeHtml(name)} เราได้รับยอดชำระเงินของคุณเรียบร้อยแล้ว คุณสามารถเปิดดูหรือพิมพ์หลักฐานการชำระเงินได้จากลิงก์ด้านล่าง
      </p>
      ${infoBox([
          { label: 'รายการ', value: escapeHtml(courseName) },
          { label: 'จำนวนเงิน', value: formattedAmount },
          { label: 'หมายเลขอ้างอิง', value: `<span style="font-family:${MONO_STACK};font-size:13px;">${escapeHtml(paymentId)}</span>` },
          { label: 'สถานะ', value: statusPill('ชำระแล้ว') },
      ])}
      <div style="text-align:center;margin:28px 0 16px;">
        ${button('ดูและพิมพ์ใบเสร็จรับเงิน', receiptUrl)}
      </div>
      <p style="text-align:center;margin:0 0 20px;">
        ${secondaryLink('ไปยังคอร์สของฉัน', dashboardUrl)}
      </p>
      <p style="color:${COLORS.secondary};font-size:13px;line-height:1.65;margin:16px 0 0;border-top:1px solid ${COLORS.border};padding-top:16px;">
        อีเมลนี้เป็นหลักฐานยืนยันการชำระเงิน กรุณาเก็บไว้หรือแจ้งหมายเลขอ้างอิงหากต้องการติดต่อทีมงาน
      </p>
    `,
        `ชำระเงินสำเร็จ ${formattedAmount} สำหรับ ${courseName} (อ้างอิง ${paymentId})`,
    );

    const text = [
        `สวัสดีครับ ${name}`,
        '',
        'ยืนยันการชำระเงินสำเร็จ',
        `รายการ: ${courseName}`,
        `จำนวนเงิน: ${formattedAmount}`,
        `หมายเลขอ้างอิง: ${paymentId}`,
        'สถานะ: ชำระแล้ว',
        '',
        `ดูและพิมพ์ใบเสร็จรับเงิน: ${receiptUrl}`,
        `ไปยังคอร์สของฉัน: ${dashboardUrl}`,
    ].join('\n');

    return sendEmail('payment_confirmation', email, `ยืนยันการชำระเงิน - ${courseName}`, html, { text });
}

/**
 * Send certificate issued email
 */
export async function sendCertificateEmail({
    email,
    name,
    courseName,
    certificateCode,
}: SendCertificateEmailParams) {
    const certUrl = `${getAppUrl()}/certificate/${encodeURIComponent(certificateCode)}`;

    const html = emailLayout(
        `
      <h2 style="color:${COLORS.ink};font-size:22px;line-height:1.35;margin:0 0 8px;font-weight:700;">ยินดีด้วย! คุณได้รับใบรับรองแล้ว</h2>
      <p style="color:${COLORS.secondary};font-size:15px;line-height:1.75;margin:0 0 16px;">
        สวัสดีครับ ${escapeHtml(name)} ขอแสดงความยินดีที่คุณเรียนจบหลักสูตรครบทุกบทเรียบร้อยแล้ว
      </p>
      ${infoBox([
          { label: 'หลักสูตร', value: escapeHtml(courseName) },
          { label: 'รหัสใบรับรอง', value: `<span style="font-family:${MONO_STACK};color:${COLORS.primary};font-weight:700;letter-spacing:0.03em;">${escapeHtml(certificateCode)}</span>` },
          { label: 'สถานะ', value: statusPill('ออกใบรับรองแล้ว') },
      ])}
      <div style="text-align:center;margin:28px 0 16px;">
        ${button('ดูและดาวน์โหลดใบรับรอง', certUrl)}
      </div>
      <p style="color:${COLORS.secondary};font-size:13px;line-height:1.65;margin:16px 0 0;border-top:1px solid ${COLORS.border};padding-top:16px;">
        คุณสามารถดาวน์โหลดใบรับรองเป็นไฟล์ภาพความละเอียดสูง หรือแชร์ลิงก์เพื่อให้ผู้ว่าจ้างตรวจสอบความถูกต้องได้ทันที
      </p>
    `,
        `ยินดีด้วย! ใบรับรอง ${courseName} (${certificateCode}) พร้อมดาวน์โหลดแล้ว`,
    );

    const text = [
        `สวัสดีครับ ${name}`,
        '',
        'ยินดีด้วย! คุณเรียนจบหลักสูตรและได้รับใบรับรองแล้ว',
        `หลักสูตร: ${courseName}`,
        `รหัสใบรับรอง: ${certificateCode}`,
        '',
        `ดูและดาวน์โหลดใบรับรอง: ${certUrl}`,
    ].join('\n');

    return sendEmail('certificate', email, `ใบรับรองสำเร็จหลักสูตร: ${courseName}`, html, { text, priority: 'high' });
}
