'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { TriangleAlert, VideoOff } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { connectBunnyPlayer, type BunnyPlayerCallbacks } from '@/lib/bunny/player-adapter';
import { cn } from '@/lib/utils';

interface BunnyPlayerProps {
  videoId: string;
  libraryId?: string;
  lessonTitle?: string;
  autoplay?: boolean;
  className?: string;
  resumeAtSeconds?: number;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onPlay?: () => void;
  onPause?: () => void;
  onEnded?: () => void;
  onError?: () => void;
  onResume?: (seconds: number) => void;
}

type VideoType = 'youtube' | 'vimeo' | 'bunny' | 'unknown';

function detectVideoType(url: string): VideoType {
  if (url.includes('youtube.com') || url.includes('youtube-nocookie.com') || url.includes('youtu.be')) return 'youtube';
  if (url.includes('vimeo.com')) return 'vimeo';
  if (url.includes('iframe.mediadelivery.net') || url.includes('video.bunnycdn.com')) return 'bunny';
  return 'unknown';
}

function getYouTubeId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=)([^&\s]+)/,
    /(?:youtu\.be\/)([^?\s]+)/,
    /(?:youtube\.com\/embed\/)([^?\s]+)/,
    /(?:youtube-nocookie\.com\/embed\/)([^?\s]+)/,
    /(?:youtube\.com\/v\/)([^?\s]+)/,
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return null;
}

function getVimeoId(url: string): string | null {
  const match = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  return match ? match[1] : null;
}

function resolveEmbedUrl(videoId: string, libraryId: string | undefined, autoplay: boolean) {
  const videoType = detectVideoType(videoId);
  if (videoType === 'youtube') {
    const youtubeId = getYouTubeId(videoId);
    if (youtubeId) {
      return 'https://www.youtube-nocookie.com/embed/' + youtubeId + (autoplay ? '?autoplay=1&rel=0' : '?rel=0');
    }
  }
  if (videoType === 'vimeo') {
    const vimeoId = getVimeoId(videoId);
    if (vimeoId) {
      return 'https://player.vimeo.com/video/' + vimeoId + (autoplay ? '?dnt=1&autoplay=1' : '?dnt=1');
    }
  }
  if (videoType === 'bunny') {
    if (videoId.includes('/play/')) return videoId.replace('/play/', '/embed/');
    if (videoId.includes('/embed/')) return videoId;
    const match = videoId.match(/([a-f0-9-]{36})/i);
    if (match && libraryId) {
      return 'https://iframe.mediadelivery.net/embed/' + libraryId + '/' + match[1];
    }
    return videoId;
  }
  if (/^[a-f0-9-]{36}$/i.test(videoId) && libraryId) {
    return 'https://iframe.mediadelivery.net/embed/' + libraryId + '/' + videoId;
  }
  if (libraryId && !videoId.includes('http')) {
    return 'https://iframe.mediadelivery.net/embed/' + libraryId + '/' + videoId;
  }
  return videoId;
}

const TRUSTED_BUNNY_ORIGINS = new Set([
  'https://iframe.mediadelivery.net',
  'https://video.bunnycdn.com',
]);

function getEmbedOrigin(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

function pingBunnyReady(frame: HTMLIFrameElement | null, url: string) {
  const origin = getEmbedOrigin(url);
  if (!origin || !TRUSTED_BUNNY_ORIGINS.has(origin) || !frame?.contentWindow) return;
  try {
    frame.contentWindow.postMessage(
      JSON.stringify({
        context: 'player.js',
        version: '0.0.11',
        method: 'addEventListener',
        value: 'ready',
        listener: 'milerdev-ready-onload',
      }),
      origin,
    );
  } catch {
    // Ignore postMessage failures when the frame is still initializing or detached.
  }
}

function isPreHydratedIframeLoaded(url: string, frame: HTMLIFrameElement | null): boolean {
  if (typeof window === 'undefined' || !url) return false;
  try {
    const entries = window.performance?.getEntriesByName?.(url);
    if (
      entries?.some((entry) => {
        const resource = entry as PerformanceResourceTiming;
        return resource.initiatorType === 'iframe' && resource.responseEnd > 0;
      })
    ) {
      return true;
    }
  } catch {
    // Ignore environments without Resource Timing support.
  }

  if (!frame) return false;
  try {
    const doc = frame.contentDocument;
    if (doc && doc.readyState === 'complete' && doc.URL && doc.URL !== 'about:blank') {
      return true;
    }
  } catch {
    // Cross-origin iframe contentDocument access throws SecurityError; expected.
  }
  return false;
}

export default function BunnyPlayer({
  videoId,
  libraryId,
  lessonTitle,
  autoplay = false,
  className = '',
  resumeAtSeconds,
  onTimeUpdate,
  onPlay,
  onPause,
  onEnded,
  onError,
  onResume,
}: BunnyPlayerProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const callbacksRef = useRef<BunnyPlayerCallbacks>({});
  const resumeAtSecondsRef = useRef(resumeAtSeconds);
  const bunnyReadyRef = useRef(false);
  const [loadedUrl, setLoadedUrl] = useState('');
  const [slowUrl, setSlowUrl] = useState('');
  const [dismissedSlowUrl, setDismissedSlowUrl] = useState('');
  const [failedUrl, setFailedUrl] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    callbacksRef.current = { onTimeUpdate, onPlay, onPause, onEnded, onError, onResume };
    resumeAtSecondsRef.current = resumeAtSeconds;
  }, [onEnded, onError, onPause, onPlay, onResume, onTimeUpdate, resumeAtSeconds]);

  const finalUrl = useMemo(
    () => resolveEmbedUrl(videoId, libraryId, autoplay),
    [autoplay, libraryId, videoId],
  );
  const videoType = useMemo(() => detectVideoType(finalUrl), [finalUrl]);

  useEffect(() => {
    bunnyReadyRef.current = false;
    // The iframe may finish loading before hydration attaches onLoad.
    if (videoType !== 'bunny') return;
    const frame = iframeRef.current;
    if (!frame) return;
    const connection = connectBunnyPlayer({
      frame,
      resumeAtSeconds: resumeAtSecondsRef.current,
      callbacks: {
        onReady: () => {
          bunnyReadyRef.current = true;
          setLoadedUrl(finalUrl);
          setSlowUrl('');
        },
        onTimeUpdate: (seconds, duration) => callbacksRef.current.onTimeUpdate?.(seconds, duration),
        onPlay: () => callbacksRef.current.onPlay?.(),
        onPause: () => callbacksRef.current.onPause?.(),
        onEnded: () => callbacksRef.current.onEnded?.(),
        onResume: (seconds) => callbacksRef.current.onResume?.(seconds),
        onError: () => {
          setFailedUrl(finalUrl);
          callbacksRef.current.onError?.();
        },
      },
    });
    return () => {
      bunnyReadyRef.current = false;
      connection?.disconnect();
    };
  }, [finalUrl, reloadNonce, videoType]);

  const iframeLoaded = loadedUrl === finalUrl;
  const playerFailed = failedUrl === finalUrl;
  const playerSlow = slowUrl === finalUrl && !iframeLoaded && dismissedSlowUrl !== finalUrl;

  useEffect(() => {
    if (!finalUrl || iframeLoaded || playerFailed) return;

    let cancelled = false;
    const markLoaded = () => {
      if (cancelled) return;
      setLoadedUrl(finalUrl);
      setSlowUrl('');
    };

    // Guard against pre-hydrated non-Bunny embeds (YouTube/Vimeo) whose load event fired before hydration.
    if (videoType !== 'bunny' && reloadNonce === 0 && isPreHydratedIframeLoaded(finalUrl, iframeRef.current)) {
      queueMicrotask(markLoaded);
      return () => {
        cancelled = true;
      };
    }

    const embedOrigin = videoType !== 'bunny' ? getEmbedOrigin(finalUrl) : null;
    const handleWindowBlur = () => {
      if (iframeRef.current && document.activeElement === iframeRef.current) {
        markLoaded();
      }
    };
    const handleEmbedMessage = (event: MessageEvent) => {
      const frame = iframeRef.current;
      if (!frame?.contentWindow || !embedOrigin) return;
      if (event.source === frame.contentWindow && event.origin === embedOrigin) {
        markLoaded();
      }
    };

    if (videoType !== 'bunny') {
      window.addEventListener('blur', handleWindowBlur);
      window.addEventListener('message', handleEmbedMessage);
    }

    const timer = window.setTimeout(() => {
      if (videoType !== 'bunny' && reloadNonce === 0 && isPreHydratedIframeLoaded(finalUrl, iframeRef.current)) {
        markLoaded();
        return;
      }
      if (!cancelled) setSlowUrl(finalUrl);
    }, 8_000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (videoType !== 'bunny') {
        window.removeEventListener('blur', handleWindowBlur);
        window.removeEventListener('message', handleEmbedMessage);
      }
    };
  }, [finalUrl, iframeLoaded, playerFailed, reloadNonce, videoType]);

  const retry = () => {
    setLoadedUrl('');
    setSlowUrl('');
    setDismissedSlowUrl('');
    setFailedUrl('');
    setReloadNonce((current) => current + 1);
  };

  const dismissSlowAlert = () => {
    setDismissedSlowUrl(finalUrl);
  };

  if (!videoId) {
    return (
      <Empty className={cn('aspect-video border', className)}>
        <EmptyHeader>
          <EmptyMedia variant="icon"><VideoOff aria-hidden="true" /></EmptyMedia>
          <EmptyTitle>ไม่มีวิดีโอสำหรับบทเรียนนี้</EmptyTitle>
          <EmptyDescription>เลือกบทเรียนอื่นหรือลองกลับมาตรวจสอบอีกครั้งภายหลัง</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className={cn('relative aspect-video overflow-hidden rounded-xl bg-navy', className)}>
      {!iframeLoaded && !playerFailed && (
        <div
          aria-hidden="true"
          data-player-loading
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-navy via-navy-raised to-navy animate-pulse motion-reduce:animate-none"
        />
      )}
      <iframe
        key={finalUrl + ':' + reloadNonce}
        ref={iframeRef}
        src={finalUrl}
        title={lessonTitle ? 'วิดีโอบทเรียน ' + lessonTitle : 'วิดีโอตัวอย่างหลักสูตร'}
        onLoad={() => {
          setLoadedUrl(finalUrl);
          setSlowUrl('');
          if (videoType === 'bunny' && !bunnyReadyRef.current) {
            pingBunnyReady(iframeRef.current, finalUrl);
          }
        }}
        className="absolute inset-0 size-full border-0"
        allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
      />
      {(playerSlow || playerFailed) && (
        <div
          className={cn(
            playerFailed
              ? 'absolute inset-0 flex items-center justify-center bg-background/90 p-6'
              : 'pointer-events-none absolute inset-x-4 bottom-4 flex justify-center',
          )}
        >
          <Alert className={cn('max-w-xl', !playerFailed && 'pointer-events-auto bg-background/95 shadow-lg')}>
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>{playerFailed ? 'ยังเล่นวิดีโอนี้ไม่ได้' : 'วิดีโอกำลังโหลดช้าผิดปกติ'}</AlertTitle>
            <AlertDescription>
              <p>ลองโหลดวิดีโอใหม่ หากความคืบหน้ายังบันทึกไม่สำเร็จอาจต้องลองบันทึกอีกครั้ง</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={retry}>
                  ลองโหลดวิดีโออีกครั้ง
                </Button>
                {!playerFailed && (
                  <Button type="button" size="sm" variant="outline" onClick={dismissSlowAlert}>
                    ปิดข้อความนี้
                  </Button>
                )}
              </div>
            </AlertDescription>
          </Alert>
        </div>
      )}
    </div>
  );
}
