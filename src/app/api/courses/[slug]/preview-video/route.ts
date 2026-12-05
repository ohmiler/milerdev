import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';

import { extractBunnyVideoInfo, generateSignedVideoUrl, isBunnyVideo } from '@/lib/bunny/stream';
import { db } from '@/lib/db';
import { courses } from '@/lib/db/schema';
import { logError } from '@/lib/error-handler';
import { checkRateLimit, getClientThrottleKey, rateLimitResponse, rateLimits } from '@/lib/security/rate-limit';
import { normalizePreviewVideoUrl } from '@/lib/video/preview-url';

type RouteParams = { params: Promise<{ slug: string }> };

// GET /api/courses/[slug]/preview-video - Issue a fresh preview video URL for a published course (public)
export async function GET(request: Request, { params }: RouteParams) {
  try {
    const throttleKey = getClientThrottleKey(request);
    const rateLimit = checkRateLimit(`preview-video:${throttleKey}`, rateLimits.general);
    if (!rateLimit.success) {
      return rateLimitResponse(rateLimit.resetTime);
    }

    const { slug } = await params;
    const [course] = await db
      .select({ previewVideoUrl: courses.previewVideoUrl })
      .from(courses)
      .where(and(eq(courses.slug, slug), eq(courses.status, 'published')))
      .limit(1);

    const normalizedPreviewVideoUrl = normalizePreviewVideoUrl(course?.previewVideoUrl);
    if (!normalizedPreviewVideoUrl) {
      return NextResponse.json(
        { error: 'ไม่พบวิดีโอตัวอย่างคอร์ส' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const previewVideoUrl = isBunnyVideo(normalizedPreviewVideoUrl)
      ? (() => {
          const bunnyVideo = extractBunnyVideoInfo(normalizedPreviewVideoUrl);
          return bunnyVideo
            ? generateSignedVideoUrl(bunnyVideo.videoId, 3600, bunnyVideo.libraryId)
            : normalizedPreviewVideoUrl;
        })()
      : normalizedPreviewVideoUrl;

    return NextResponse.json(
      { previewVideoUrl },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    logError(error instanceof Error ? error : new Error(String(error)), {
      action: 'courses.slug.preview_video.fetch_failed',
    });
    return NextResponse.json(
      { error: 'ไม่สามารถโหลดวิดีโอตัวอย่างคอร์สได้ในขณะนี้' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
