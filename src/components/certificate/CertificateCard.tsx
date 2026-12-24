'use client';

import { useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { ArrowRight, Download, Printer, Share2 } from 'lucide-react';
import { absoluteUrl } from '@/lib/content/seo';
import { formatThaiDate } from '@/lib/format';
import styles from './CertificateArtifact.module.css';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

const LOGO_PATH = '/milerdev-logo-transparent.png';
const CERTIFICATE_EXPORT_WIDTH = 1200;

interface CertificateData {
  certificateCode: string;
  recipientName: string;
  courseTitle: string;
  completedAt: string;
  issuedAt: string | null;
  revokedAt: string | null;
  courseSlug: string | null;
  courseId?: string;
}

/** Tells the print styles how long a name is, so that they can keep the certificate on one sheet. */
function nameLength(name: string): CSSProperties {
  return { '--name-length': Math.max(1, name.length) } as CSSProperties;
}

async function localAssetToDataUrl(path: string): Promise<string> {
  try {
    const response = await fetch(path);
    if (!response.ok) return path;
    const blob = await response.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : path);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return path;
  }
}

export default function CertificateCard({
  cert,
  verificationUrl: providedVerificationUrl,
}: {
  cert: CertificateData;
  verificationUrl?: string;
}) {
  const downloadBusy = useRef(false);
  const logoDataUrlRef = useRef<string | null>(null);
  const verificationUrl = providedVerificationUrl ?? absoluteUrl(`/certificate/${cert.certificateCode}`);
  const cardRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const isRevoked = Boolean(cert.revokedAt);

  const completedDate = formatThaiDate(cert.completedAt);
  const issuedDate = cert.issuedAt ? formatThaiDate(cert.issuedAt) : completedDate;

  async function handleDownload() {
    if (!cardRef.current || downloadBusy.current) return;
    downloadBusy.current = true;
    setDownloading(true);
    setFeedback(null);

    let exportHost: HTMLDivElement | null = null;
    try {
      const [{ toPng }, logoDataUrl] = await Promise.all([
        import('html-to-image'),
        logoDataUrlRef.current
          ? Promise.resolve(logoDataUrlRef.current)
          : localAssetToDataUrl(LOGO_PATH),
        document.fonts?.ready ?? Promise.resolve(),
      ]);
      if (logoDataUrl.startsWith('data:')) {
        logoDataUrlRef.current = logoDataUrl;
      }

      const clone = cardRef.current.cloneNode(true) as HTMLDivElement;
      clone.classList.add(styles.certificateExport);
      clone.querySelector('#certificate-document-title')?.removeAttribute('id');

      const clonedLogo = clone.querySelector('img');
      if (clonedLogo && logoDataUrl.startsWith('data:')) {
        clonedLogo.src = logoDataUrl;
      }

      exportHost = document.createElement('div');
      exportHost.setAttribute('aria-hidden', 'true');
      exportHost.style.position = 'fixed';
      exportHost.style.top = '0';
      exportHost.style.left = '0';
      exportHost.style.width = '0';
      exportHost.style.height = '0';
      exportHost.style.overflow = 'hidden';
      exportHost.style.pointerEvents = 'none';
      exportHost.style.zIndex = '-1';
      exportHost.appendChild(clone);
      document.body.appendChild(exportHost);

      if (clonedLogo && typeof clonedLogo.decode === 'function') {
        await clonedLogo.decode().catch(() => undefined);
      }

      const measuredHeight = Math.ceil(clone.getBoundingClientRect().height) || clone.offsetHeight;
      const exportHeight = measuredHeight > 0 ? measuredHeight : undefined;
      const dataUrl = await toPng(clone, {
        width: CERTIFICATE_EXPORT_WIDTH,
        ...(exportHeight ? { height: exportHeight } : {}),
        quality: 1,
        pixelRatio: 2,
        backgroundColor: '#ffffff',
        cacheBust: true,
      });

      const link = document.createElement('a');
      link.download = `certificate-${cert.certificateCode}.png`;
      link.href = dataUrl;
      link.click();
      setFeedback({ tone: 'success', message: 'เตรียมไฟล์ใบรับรองสำหรับดาวน์โหลดแล้ว' });
    } catch {
      setFeedback({ tone: 'error', message: 'ยังสร้างไฟล์ดาวน์โหลดไม่ได้ กรุณาลองใหม่' });
    } finally {
      exportHost?.remove();
      downloadBusy.current = false;
      setDownloading(false);
    }
  }

  async function handleShare() {
    setFeedback(null);
    try {
      if (navigator.share) {
        try {
          await navigator.share({ title: 'ตรวจสอบสถานะใบรับรอง MilerDev', url: verificationUrl });
          setFeedback({ tone: 'success', message: 'แชร์ลิงก์ตรวจสอบใบรับรองแล้ว' });
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return;
        }
      }
      await navigator.clipboard.writeText(verificationUrl);
      setFeedback({ tone: 'success', message: 'คัดลอกลิงก์ตรวจสอบใบรับรองแล้ว' });
    } catch {
      setFeedback({ tone: 'error', message: 'คัดลอกลิงก์ไม่ได้ กรุณาคัดลอกจากแถบที่อยู่ของเบราว์เซอร์' });
    }
  }

  function handlePrint() {
    window.print();
  }

  return (
    <>
      <div
        className={`${styles.certificateDocument} ${isRevoked ? styles.certificateRevoked : ''}`}
        data-certificate-status={isRevoked ? 'revoked' : 'valid'}
        ref={cardRef}
        role="document"
        aria-labelledby="certificate-document-title"
      >
        {isRevoked && <div className={styles.revokedWatermark}>REVOKED / เพิกถอนแล้ว</div>}

        <header className={styles.certificateMasthead}>
          <div className={styles.certificateBrand}>
            <img src={LOGO_PATH} alt="MilerDev" width={34} height={34} />
            <span>MilerDev Learning</span>
          </div>
          <div className={styles.certificateMastheadRow}>
            <div className={styles.certificateHeading}>
              <p>Certificate of Completion</p>
              <strong id="certificate-document-title">ใบรับรองการสำเร็จหลักสูตร</strong>
            </div>
            <span className={styles.certificateSerial}>NO. {cert.certificateCode}</span>
          </div>
        </header>

        <div className={styles.certificateBody}>
          <p className={styles.certificateIntro}>เอกสารฉบับนี้รับรองว่า</p>
          <h2 style={nameLength(cert.recipientName)}>{cert.recipientName}</h2>
          <p className={styles.certificateIntro}>ได้สำเร็จหลักสูตร</p>
          <h3 style={nameLength(cert.courseTitle)}>{cert.courseTitle}</h3>

          <div className={styles.certificateRule} aria-hidden="true" />

          <dl className={styles.certificateDetails}>
            <div><dt>วันที่สำเร็จ</dt><dd>{completedDate}</dd></div>
            <div><dt>วันที่ออกใบรับรอง</dt><dd>{issuedDate}</dd></div>
            <div><dt>สถานะเอกสาร</dt><dd>{isRevoked ? 'เพิกถอนแล้ว' : 'ตรวจสอบได้'}</dd></div>
          </dl>
        </div>

        <footer className={styles.certificateFooter}>
          <div>
            <span>ISSUED BY</span>
            <strong>MilerDev</strong>
          </div>
          <div>
            <span>VERIFICATION CODE</span>
            <strong>{cert.certificateCode}</strong>
          </div>
        </footer>
        <div className={styles.verificationNotice}>
          <p>ไฟล์นี้เป็นสำเนา ณ เวลาดาวน์โหลด สถานะใบรับรองอาจเปลี่ยนแปลง โปรดตรวจสอบสถานะปัจจุบันที่</p>
          <a href={verificationUrl}>{verificationUrl}</a>
        </div>
      </div>

      <div role="group" className="mt-8 flex flex-wrap justify-center gap-3 print:hidden" aria-label="เครื่องมือใบรับรอง">
        <Button type="button" onClick={handleDownload} disabled={downloading}>
          {downloading ? <><Spinner data-icon="inline-start" aria-hidden="true" />กำลังสร้างไฟล์...</> : <><Download data-icon="inline-start" aria-hidden="true" />ดาวน์โหลด PNG</>}
        </Button>
        <Button variant="outline" type="button" onClick={handlePrint}>
          <Printer data-icon="inline-start" aria-hidden="true" />พิมพ์ใบรับรอง
        </Button>
        <Button variant="outline" type="button" onClick={handleShare}><Share2 data-icon="inline-start" aria-hidden="true" />แชร์ลิงก์ตรวจสอบ</Button>
        {cert.courseSlug && <Button asChild variant="outline"><Link href={`/courses/${cert.courseSlug}`}>ดูรายละเอียดคอร์ส<ArrowRight data-icon="inline-end" aria-hidden="true" /></Link></Button>}
      </div>

      {feedback ? (
        <Alert
          className="mx-auto mt-3 max-w-xl print:hidden"
          variant={feedback.tone === 'error' ? 'destructive' : 'success'}
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          <AlertDescription>{feedback.message}</AlertDescription>
        </Alert>
      ) : null}
    </>
  );
}
