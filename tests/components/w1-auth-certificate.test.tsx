/** @vitest-environment jsdom */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PasswordPolicyFeedback from '@/components/auth/PasswordPolicyFeedback';
import CertificateCard from '@/components/certificate/CertificateCard';

const mocks = vi.hoisted(() => ({
  toPng: vi.fn(),
}));

vi.mock('html-to-image', () => ({
  toPng: mocks.toPng,
}));

const sampleCert = {
  certificateCode: 'CERT-2026-W14',
  recipientName: 'สมชาย นักพัฒนา',
  courseTitle: 'TypeScript และ Next.js สำหรับงานจริง',
  completedAt: '2026-08-01T00:00:00.000Z',
  issuedAt: '2026-08-02T00:00:00.000Z',
  revokedAt: null,
  courseSlug: 'typescript-nextjs',
};

describe('W1.4 PasswordPolicyFeedback', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders wrapping vertical checklist rows and a live character counter without a strength progressbar', () => {
    const { container } = render(
      <PasswordPolicyFeedback password="รหัสสั้น" id="pw-policy" />,
    );

    const card = container.querySelector('#pw-policy');
    expect(card?.getAttribute('aria-live')).toBeNull();
    const counter = screen.getByText('8/15 ตัวอักษร');
    expect(counter.getAttribute('aria-live')).toBe('polite');
    expect(screen.queryByRole('progressbar')).toBeNull();

    const list = card?.querySelector('ul');
    expect(list?.className).toContain('flex-col');
    expect(list?.className).not.toContain('sm:grid-cols-2');

    const lengthItem = screen.getByText('ยาว 15–128 ตัวอักษร').closest('li');
    const charItem = screen.getByText('ไม่มีอักขระควบคุมหรืออักขระที่ไม่สมบูรณ์').closest('li');
    expect(lengthItem?.className).toContain('items-start');
    expect(lengthItem?.textContent).toContain('ยังไม่ผ่าน');
    expect(charItem?.className).toContain('items-start');
    expect(charItem?.textContent).toContain('ผ่าน');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('updates counter and checklist status for valid Thai passphrases and oversized passwords', () => {
    const { rerender } = render(
      <PasswordPolicyFeedback password="เรียนโค้ดทุกวัน 2026" id="pw-policy" />,
    );

    expect(screen.getByText('20/15 ตัวอักษร')).toBeTruthy();
    expect(screen.getByText('ยาว 15–128 ตัวอักษร').closest('li')?.textContent).toContain('ผ่าน');
    expect(screen.queryByRole('alert')).toBeNull();

    rerender(<PasswordPolicyFeedback password={'a'.repeat(129)} id="pw-policy" />);
    expect(screen.getByText(/129\/15 ตัวอักษร/)).toBeTruthy();
    expect(screen.getByText('ยาว 15–128 ตัวอักษร').closest('li')?.textContent).toContain('ยังไม่ผ่าน');
  });

  it('surfaces a wrapping invalid-character alert when control characters are present', () => {
    render(<PasswordPolicyFeedback password={'valid-passphrase-\u0007'} id="pw-policy" />);

    const charItem = screen.getByText('ไม่มีอักขระควบคุมหรืออักขระที่ไม่สมบูรณ์').closest('li');
    expect(charItem?.textContent).toContain('ยังไม่ผ่าน');
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('พบอักขระควบคุมหรืออักขระที่ไม่สมบูรณ์');
  });
});

describe('W1.4 CertificateCard export, wordmark, and print actions', () => {
  beforeEach(() => {
    mocks.toPng.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('names the issuer with the drawn wordmark, which needs no image file', () => {
    render(<CertificateCard cert={sampleCert} />);

    const brand = screen.getByRole('img', { name: 'MilerDev Learning' });
    expect(brand.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('document').querySelector('img')).toBeNull();
  });

  it('dynamically imports html-to-image, exports a 1200px landscape clone without fetching anything, and cleans up the DOM', async () => {
    let capturedNode: HTMLElement | null = null;
    mocks.toPng.mockImplementation(async (node: HTMLElement) => {
      capturedNode = node;
      return 'data:image/png;base64,ZmFrZQ==';
    });

    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(<CertificateCard cert={sampleCert} />);
    fireEvent.click(screen.getByRole('button', { name: 'ดาวน์โหลด PNG' }));

    await screen.findByText('เตรียมไฟล์ใบรับรองสำหรับดาวน์โหลดแล้ว');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.toPng).toHaveBeenCalledTimes(1);
    expect(mocks.toPng).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      expect.objectContaining({
        width: 1200,
        pixelRatio: 2,
        backgroundColor: '#ffffff',
      }),
    );
    expect(capturedNode).not.toBeNull();
    expect(capturedNode).not.toBe(screen.getByRole('document'));
    expect((capturedNode as HTMLElement | null)?.className).toContain('certificateExport');
    expect(document.body.contains(capturedNode)).toBe(false);
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('hands the PNG export a wordmark that carries its own colours', async () => {
    const sheet = document.createElement('style');
    sheet.textContent = 'svg * { fill: rgb(0, 171, 255); stroke: rgb(1, 2, 3); }';
    document.head.appendChild(sheet);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    let partStyles: (string | null)[] = [];
    mocks.toPng.mockImplementation(async (node: HTMLElement) => {
      partStyles = [...node.querySelectorAll('svg *')].map((part) => part.getAttribute('style'));
      return 'data:image/png;base64,ZmFrZQ==';
    });

    render(<CertificateCard cert={sampleCert} />);
    fireEvent.click(screen.getByRole('button', { name: 'ดาวน์โหลด PNG' }));

    await waitFor(() => expect(mocks.toPng).toHaveBeenCalledTimes(1));
    expect(partStyles.length).toBeGreaterThan(0);
    for (const style of partStyles) {
      expect(style).toContain('rgb(0, 171, 255)');
      expect(style).toContain('rgb(1, 2, 3)');
    }
    sheet.remove();
  });

  it('cleans up offscreen export host even when PNG export fails', async () => {
    let capturedNode: HTMLElement | null = null;
    mocks.toPng.mockImplementation(async (node: HTMLElement) => {
      capturedNode = node;
      throw new Error('canvas blocked');
    });

    render(<CertificateCard cert={sampleCert} />);
    fireEvent.click(screen.getByRole('button', { name: 'ดาวน์โหลด PNG' }));

    await screen.findByText('ยังสร้างไฟล์ดาวน์โหลดไม่ได้ กรุณาลองใหม่');
    expect(capturedNode).not.toBeNull();
    expect(document.body.contains(capturedNode)).toBe(false);
  });

  it('uses server-provided verificationUrl verbatim for display and sharing to prevent hydration mismatches', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    render(
      <CertificateCard
        cert={sampleCert}
        verificationUrl="http://127.0.0.1:3100/certificate/CERT-2026-W14"
      />,
    );

    const link = screen.getByRole('link', { name: 'http://127.0.0.1:3100/certificate/CERT-2026-W14' });
    expect(link.getAttribute('href')).toBe('http://127.0.0.1:3100/certificate/CERT-2026-W14');

    fireEvent.click(screen.getByRole('button', { name: 'แชร์ลิงก์ตรวจสอบ' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('http://127.0.0.1:3100/certificate/CERT-2026-W14'));
  });

  it('provides a Thai print button calling window.print and hides controls when printing', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(<CertificateCard cert={sampleCert} />);

    const printButton = screen.getByRole('button', { name: 'พิมพ์ใบรับรอง' });
    expect(printButton.closest('[role="group"]')?.className).toContain('print:hidden');

    fireEvent.click(printButton);
    expect(printSpy).toHaveBeenCalledTimes(1);
  });
});

describe('W1.4 static source and CSS module contracts', () => {
  const readSource = (relativePath: string) =>
    readFileSync(resolve(process.cwd(), relativePath), 'utf8');

  it('uses dynamic import for html-to-image instead of a static top-level import', () => {
    const cardSource = readSource('src/components/certificate/CertificateCard.tsx');
    expect(cardSource).not.toMatch(/^import\s+.*from\s+['"]html-to-image['"]/m);
    expect(cardSource).toContain("import('html-to-image')");
  });

  it('enforces flow-based serial layout, >=13px Thai font floor, notice border, landscape export, and print styles in CSS module', () => {
    const css = readSource('src/components/certificate/CertificateArtifact.module.css');

    const serialBlock = css.match(/\.certificateSerial\s*\{[^}]*\}/)?.[0] ?? '';
    expect(serialBlock).not.toContain('position: absolute');

    const remFontSizes = [...css.matchAll(/(?:font-size:\s*|font:\s*[^;]*?)(\d*\.?\d+)rem/g)].map(
      (match) => Number(match[1]),
    );
    expect(remFontSizes.length).toBeGreaterThan(0);
    for (const rem of remFontSizes) {
      expect(rem).toBeGreaterThanOrEqual(0.8125);
    }

    const noticeBlock = css.match(/\.verificationNotice\s*\{[^}]*\}/)?.[0] ?? '';
    expect(noticeBlock).toContain('border-top:');

    expect(css).not.toContain('prefers-reduced-motion');
    expect(css).toContain('.certificateExport');
    expect(css).toContain('width: 1200px');
    expect(css).toContain('@media print');
    expect(css).toContain('print-color-adjust: exact');
    expect(css).toContain('-webkit-print-color-adjust: exact');
  });

  it('keeps notFound() intact and marks non-certificate chrome print:hidden on /certificate/[code]/page.tsx', () => {
    const pageSource = readSource('src/app/certificate/[code]/page.tsx');
    expect(pageSource).toContain('if (!cert) notFound();');
    expect(pageSource).toContain('<div className="print:hidden"><Navbar');
    expect(pageSource).toContain('<div className="print:hidden"><Footer /></div>');
    expect(pageSource).toMatch(/<header[^>]*print:hidden/);
  });
});
