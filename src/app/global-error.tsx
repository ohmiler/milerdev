'use client';

import { useEffect } from 'react';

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

  const handleRetry = () => {
    if (retry) {
      retry();
      return;
    }
    if (reset) {
      reset();
      return;
    }
    window.location.reload();
  };

  return (
    <html lang="th">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          backgroundColor: '#f6f8fb',
          color: '#0f172a',
          fontFamily: "'IBM Plex Sans Thai', 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif",
        }}
      >
        <title>เกิดข้อผิดพลาด | MilerDev</title>
        <main
          style={{
            width: '100%',
            maxWidth: '520px',
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '16px',
            padding: '32px 28px',
            boxShadow: '0 8px 24px rgba(15, 23, 42, 0.06)',
          }}
        >
          <p
            style={{
              margin: '0 0 8px',
              fontSize: '12px',
              fontWeight: 600,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#475569',
            }}
          >
            ERR · MilerDev
          </p>
          <h1
            style={{
              margin: '0 0 12px',
              fontSize: '24px',
              lineHeight: 1.35,
              fontWeight: 700,
              color: '#0f172a',
            }}
          >
            เกิดข้อผิดพลาดที่ไม่คาดคิด
          </h1>
          <p
            style={{
              margin: '0 0 16px',
              fontSize: '15px',
              lineHeight: 1.7,
              color: '#475569',
            }}
          >
            หน้านี้ไม่สามารถแสดงผลต่อได้ในขณะนี้ กรุณาลองโหลดใหม่อีกครั้ง หรือกลับไปที่หน้าแรก
          </p>
          <p
            style={{
              margin: '0 0 24px',
              fontSize: '13px',
              lineHeight: 1.6,
              color: '#64748b',
            }}
          >
            รายละเอียดทางเทคนิคถูกเก็บไว้สำหรับการตรวจสอบและจะไม่แสดงบนหน้านี้
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
            <button
              type="button"
              onClick={handleRetry}
              style={{
                padding: '10px 20px',
                borderRadius: '10px',
                border: 'none',
                backgroundColor: '#0062cc',
                color: '#ffffff',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              ลองใหม่อีกครั้ง
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- global-error replaces RootLayout so a full document load recovers cleanly */}
            <a
              href="/"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '10px 20px',
                borderRadius: '10px',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#0f172a',
                fontSize: '14px',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              กลับหน้าแรก
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
