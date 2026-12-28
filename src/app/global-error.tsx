'use client';

import './globals.css';
import { useEffect } from 'react';

import PageUpdating from '@/components/status/PageUpdating';
import { useMissingFileRecovery } from '@/components/status/useMissingFileRecovery';

export default function GlobalError({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
}) {
  useEffect(() => {
    console.error('Global application error:', error);
  }, [error]);

  const { recovering, retry: handleRetry } = useMissingFileRecovery(error, () => {
    if (retry) {
      retry();
      return;
    }
    if (reset) {
      reset();
      return;
    }
    window.location.reload();
  });

  return (
    <html lang="th">
      <head>
        <title>เกิดข้อผิดพลาด | MilerDev</title>
      </head>
      <body
        data-theme="light"
        className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground antialiased"
      >
        {recovering ? <PageUpdating /> : (
        <main className="w-full max-w-lg rounded-2xl border border-border bg-card p-8 shadow-sm">
          <p className="mb-2 text-sm font-semibold tracking-wider uppercase text-muted-foreground">
            ERR · MilerDev
          </p>
          <h1 className="mb-3 text-2xl font-bold leading-snug text-foreground">
            เกิดข้อผิดพลาดที่ไม่คาดคิด
          </h1>
          <p className="mb-4 text-base leading-relaxed text-muted-foreground">
            หน้านี้ไม่สามารถแสดงผลต่อได้ในขณะนี้ กรุณาลองโหลดใหม่อีกครั้ง หรือกลับไปที่หน้าแรก
          </p>
          <p className="mb-6 text-sm leading-relaxed text-muted-foreground">
            รายละเอียดทางเทคนิคถูกเก็บไว้สำหรับการตรวจสอบและจะไม่แสดงบนหน้านี้
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex cursor-pointer items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              ลองใหม่อีกครั้ง
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- global-error replaces RootLayout so a full document load recovers cleanly */}
            <a
              href="/"
              className="inline-flex items-center justify-center rounded-lg border border-border bg-background px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
            >
              กลับหน้าแรก
            </a>
          </div>
        </main>
        )}
      </body>
    </html>
  );
}
