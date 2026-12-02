'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Download, Share2 } from 'lucide-react';
import { toPng } from 'html-to-image';
import { absoluteUrl } from '@/lib/content/seo';
import styles from './CertificateArtifact.module.css';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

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

async function localAssetToDataUrl(path: string): Promise<string> {
  try {
    const response = await fetch(path);
    const blob = await response.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return path;
  }
}

export default function CertificateCard({ cert }: { cert: CertificateData }) {
  const downloadBusy = useRef(false);
  const verificationUrl = absoluteUrl(`/certificate/${cert.certificateCode}`);
  const cardRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [logoDataUrl, setLogoDataUrl] = useState('/milerdev-logo-transparent.png');
  const isRevoked = Boolean(cert.revokedAt);

  useEffect(() => {
    void localAssetToDataUrl('/milerdev-logo-transparent.png').then(setLogoDataUrl);
  }, []);

  const completedDate = new Date(cert.completedAt).toLocaleDateString('th-TH', {
    year: 'numeric', month: 'long', day: 'numeric',
  });
  const issuedDate = cert.issuedAt
    ? new Date(cert.issuedAt).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })
    : completedDate;

  async function handleDownload() {
    if (!cardRef.current || downloadBusy.current) return;
    downloadBusy.current = true;
    setDownloading(true);
    setFeedback(null);

    try {
      await document.fonts?.ready;
      const dataUrl = await toPng(cardRef.current, {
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
            <img src={logoDataUrl} alt="MilerDev" />
            <span>MilerDev Learning</span>
          </div>
          <div className={styles.certificateHeading}>
            <p>Certificate of Completion</p>
            <strong id="certificate-document-title">ใบรับรองการสำเร็จหลักสูตร</strong>
          </div>
          <span className={styles.certificateSerial}>NO. {cert.certificateCode}</span>
        </header>

        <div className={styles.certificateBody}>
          <p className={styles.certificateIntro}>เอกสารฉบับนี้รับรองว่า</p>
          <h2>{cert.recipientName}</h2>
          <p className={styles.certificateIntro}>ได้สำเร็จหลักสูตร</p>
          <h3>{cert.courseTitle}</h3>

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

      <div role="group" className="mt-8 flex flex-wrap justify-center gap-3" aria-label="เครื่องมือใบรับรอง">
        <Button type="button" onClick={handleDownload} disabled={downloading}>
          {downloading ? <><Spinner data-icon="inline-start" />กำลังสร้างไฟล์...</> : <><Download data-icon="inline-start" aria-hidden="true" />ดาวน์โหลด PNG</>}
        </Button>
        <Button variant="outline" type="button" onClick={handleShare}><Share2 data-icon="inline-start" aria-hidden="true" />แชร์ลิงก์ตรวจสอบ</Button>
        {cert.courseSlug && <Button asChild variant="outline"><Link href={`/courses/${cert.courseSlug}`}>ดูรายละเอียดคอร์ส<ArrowRight data-icon="inline-end" aria-hidden="true" /></Link></Button>}
      </div>

      {feedback ? (
        <Alert
          className="mx-auto mt-3 max-w-xl"
          variant={feedback.tone === 'error' ? 'destructive' : 'default'}
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          <AlertDescription>{feedback.message}</AlertDescription>
        </Alert>
      ) : null}
    </>
  );
}
