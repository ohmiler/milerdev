'use client';

import { useEffect, useState } from 'react';
import { Copy, Share2 } from 'lucide-react';

import { FacebookIcon, LineIcon, XIcon } from '@/components/content/SocialIcons';
import { Button } from '@/components/ui/button';
import { buildShareLinks } from '@/lib/sale/sale-offer';

/**
 * Share this page on Facebook, LINE or X, copy its link, or use the phone's own share menu where the browser
 * has one (ADR 0023). Each network link opens that network's share screen in a new tab.
 */
export default function ShareButtons({ url, text }: { url: string; text: string }) {
  const [canShare, setCanShare] = useState(false);
  const [status, setStatus] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const links = buildShareLinks(url, text);

  useEffect(() => {
    queueMicrotask(() => setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function'));
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus({ tone: 'success', text: 'คัดลอกลิงก์แล้ว' });
    } catch {
      setStatus({ tone: 'error', text: 'คัดลอกไม่ได้ กรุณาคัดลอกลิงก์ด้านบน' });
    }
  };

  const share = async () => {
    try {
      await navigator.share({ url, text });
    } catch {
      // The visitor closed the share menu; nothing to report.
    }
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <ul className="flex flex-wrap justify-center gap-3" aria-label="แชร์หน้านี้">
        {canShare ? (
          <li>
            <Button type="button" variant="secondary" size="lg" onClick={() => void share()}><Share2 data-icon="inline-start" aria-hidden="true" />แชร์</Button>
          </li>
        ) : null}
        <li>
          <Button asChild variant="outline" size="lg">
            <a href={links.facebook} target="_blank" rel="noopener noreferrer"><FacebookIcon />Facebook{' '}<span className="sr-only">(เปิดในแท็บใหม่)</span></a>
          </Button>
        </li>
        <li>
          <Button asChild variant="outline" size="lg">
            <a href={links.line} target="_blank" rel="noopener noreferrer"><LineIcon />LINE{' '}<span className="sr-only">(เปิดในแท็บใหม่)</span></a>
          </Button>
        </li>
        <li>
          <Button asChild variant="outline" size="lg">
            <a href={links.x} target="_blank" rel="noopener noreferrer"><XIcon />X{' '}<span className="sr-only">(เปิดในแท็บใหม่)</span></a>
          </Button>
        </li>
        <li>
          <Button type="button" variant="outline" size="lg" onClick={() => void copy()}><Copy data-icon="inline-start" aria-hidden="true" />คัดลอกลิงก์</Button>
        </li>
      </ul>
      <p className="text-sm text-muted-foreground">{url.replace(/^https?:\/\//, '')}</p>
      <p role="status" className={status?.tone === 'error' ? 'min-h-6 text-sm font-medium text-destructive' : 'min-h-6 text-sm font-medium text-success'}>
        {status?.text ?? ''}
      </p>
    </div>
  );
}
