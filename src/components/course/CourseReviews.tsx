'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { MessageSquare, Star } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Pagination, PaginationContent, PaginationItem } from '@/components/ui/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useEnrollment } from '@/components/course/CourseDetailClient';
import {
  buildCourseReviewHref,
  normalizeCourseReviewQuery,
  type CourseReviewQuery,
  type CourseReviewSort,
} from '@/lib/courses/review-query';
import { formatThaiDate } from '@/lib/format';
import { useLoad } from '@/lib/hooks/use-load';
import { cn } from '@/lib/utils';

interface Review {
  id: string;
  rating: number;
  comment: string | null;
  displayName: string;
  isVerified: boolean;
  createdAt: string;
}

interface Stats {
  avgRating: number;
  totalReviews: number;
  distribution: Record<number, number>;
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface CourseReviewsProps {
  courseSlug: string;
  isEnrolled?: boolean;
  initialStats?: Stats | null;
}

function StarRating({ rating, interactive = false, onChange, labelledBy }: {
  rating: number;
  interactive?: boolean;
  onChange?: (r: number) => void;
  labelledBy?: string;
}) {
  const stars = [1, 2, 3, 4, 5];

  if (interactive) {
    return (
      <ToggleGroup
        type="single"
        variant="outline"
        value={rating > 0 ? String(rating) : ''}
        onValueChange={(value) => value && onChange?.(Number(value))}
        aria-label={labelledBy ? undefined : 'คะแนนรีวิว'}
        aria-labelledby={labelledBy}
      >
        {stars.map(star => (
          <ToggleGroupItem key={star} value={String(star)} size="sm" aria-label={`${star} ดาว`}>
            <Star
              className={cn(star <= rating ? 'text-[var(--color-warning-strong)]' : 'text-muted-foreground')}
              fill={star <= rating ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    );
  }

  return (
    <div role="img" className="flex gap-0.5" aria-label={`${rating} จาก 5 ดาว`}>
      {stars.map(star => (
        <Star
          key={star}
          className={cn('size-4', star <= rating ? 'text-[var(--color-warning-strong)]' : 'text-muted-foreground/50')}
          fill={star <= rating ? 'currentColor' : 'none'}
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

function ReviewBar({ count, total }: { count: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.max(0, (count / total) * 100)) : 0;
  return (
    <span aria-hidden="true" className="relative block h-2 w-full overflow-hidden rounded-full bg-muted">
      <span
        className="block h-full rounded-full bg-primary transition-[width] duration-200 motion-reduce:transition-none"
        style={{ width: `${pct}%` }}
      />
    </span>
  );
}

export default function CourseReviews({ courseSlug, isEnrolled, initialStats = null }: CourseReviewsProps) {
  const enrollment = useEnrollment();
  const enrolled = isEnrolled ?? enrollment.isEnrolled;
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const reviewSortParam = searchParams.get('reviewSort') ?? undefined;
  const reviewRatingParam = searchParams.get('reviewRating') ?? undefined;
  const reviewPageParam = searchParams.get('reviewPage') ?? undefined;
  const normalized = useMemo(() => normalizeCourseReviewQuery({
    reviewSort: reviewSortParam,
    reviewRating: reviewRatingParam,
    reviewPage: reviewPageParam,
  }), [reviewPageParam, reviewRatingParam, reviewSortParam]);
  const { sort, rating: filterRating, page: currentPage } = normalized.query;
  const [reviews, setReviews] = useState<Review[]>([]);
  const [stats, setStats] = useState<Stats | null>(initialStats);
  const [pagination, setPagination] = useState<Pagination | null>(null);

  // Form
  const ratingLabelId = useId();
  const submitBusyRef = useRef(false);
  const [showForm, setShowForm] = useState(false);
  const [formRating, setFormRating] = useState(0);
  const [formComment, setFormComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState(false);

  const updateReviewQuery = useCallback((overrides: Partial<CourseReviewQuery>) => {
    router.push(
      buildCourseReviewHref(pathname, searchParams, normalized.query, overrides),
      { scroll: false },
    );
  }, [normalized.query, pathname, router, searchParams]);

  const reviewsUrl = `/api/courses/${courseSlug}/reviews?${new URLSearchParams({
    page: currentPage.toString(),
    sort,
    ...(filterRating ? { rating: filterRating.toString() } : {}),
  })}`;
  const { loading, error, reload: reloadReviews } = useLoad(reviewsUrl, async (signal) => {
    const res = await fetch(reviewsUrl, { signal });
    if (!res.ok) throw new Error('Review request failed');
    const data = await res.json();
    setReviews(data.reviews || []);
    setStats(data.stats || null);
    setPagination(data.pagination || null);
  });
  const fetchError = error ? 'ไม่สามารถโหลดรีวิวได้ในขณะนี้' : '';

  useEffect(() => {
    if (!normalized.isCanonical) {
      router.replace(
        buildCourseReviewHref(pathname, searchParams, normalized.query),
        { scroll: false },
      );
    }
  }, [normalized.isCanonical, normalized.query, pathname, router, searchParams]);

  const handleSubmit = async () => {
    if (submitBusyRef.current) return;
    if (formRating === 0) {
      setSubmitError('กรุณาให้คะแนน');
      return;
    }
    submitBusyRef.current = true;
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await fetch(`/api/courses/${courseSlug}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating: formRating, comment: formComment }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error || 'เกิดข้อผิดพลาด');
        return;
      }
      setSubmitSuccess(true);
      setShowForm(false);
      setFormRating(0);
      setFormComment('');
      if (currentPage === 1) {
        await reloadReviews();
      } else {
        updateReviewQuery({ page: 1 });
      }
    } catch {
      setSubmitError('เกิดข้อผิดพลาด กรุณาลองใหม่');
    } finally {
      submitBusyRef.current = false;
      setSubmitting(false);
    }
  };

  const formatDate = (dateStr: string) => {
    return formatThaiDate(dateStr);
  };

  const hasStats = Boolean(stats && stats.totalReviews > 0);
  const showSort = hasStats || Boolean(filterRating);
  const showActionsBar = showSort || Boolean(filterRating) || (enrolled && !submitSuccess);
  const showSkeleton = loading && reviews.length === 0 && !(stats && stats.totalReviews === 0 && !filterRating);

  return (
    <div className={cn('grid gap-10', hasStats && 'lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12')}>
      {/* Stats Summary: ADR 0022 puts it in its own column beside the reviews. */}
      {hasStats && stats && (
        <section aria-label="สรุปคะแนนรีวิว" className="grid content-start gap-2">
          <div className="font-heading text-6xl leading-none font-bold tracking-tight tabular-nums">{stats.avgRating.toFixed(1)}</div>
          <StarRating rating={Math.round(stats.avgRating)} />
          <div className="text-sm text-muted-foreground tabular-nums">จาก {stats.totalReviews} รีวิว</div>
          <div className="mt-3 grid gap-1">
            {[5, 4, 3, 2, 1].map(star => (
              <Button
                key={star}
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => updateReviewQuery({
                  rating: filterRating === star ? null : star,
                  page: 1,
                })}
                className="grid h-auto min-h-8 grid-cols-[1rem_1rem_minmax(0,1fr)_2rem] items-center justify-normal gap-2 px-1 py-1 tabular-nums transition-opacity data-[muted=true]:opacity-45 aria-pressed:bg-secondary/60"
                data-muted={Boolean(filterRating && filterRating !== star)}
                aria-pressed={filterRating === star}
              >
                <span className="text-right">{star}</span>
                <Star data-icon="inline-start" className="text-[var(--color-warning-strong)]" fill="currentColor" aria-hidden="true" />
                <ReviewBar count={stats.distribution[star] || 0} total={stats.totalReviews} />
                <span className="text-right text-muted-foreground">{stats.distribution[star] || 0}</span>
              </Button>
            ))}
          </div>
        </section>
      )}

      <div className="min-w-0">
      {/* Actions */}
      {showActionsBar && (
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {showSort && (
            <NativeSelect
              value={sort}
              onChange={(event) => updateReviewQuery({
                sort: event.target.value as CourseReviewSort,
                page: 1,
              })}
              aria-label="เรียงรีวิว"
            >
              <NativeSelectOption value="latest">ล่าสุด</NativeSelectOption>
              <NativeSelectOption value="highest">คะแนนสูงสุด</NativeSelectOption>
              <NativeSelectOption value="lowest">คะแนนต่ำสุด</NativeSelectOption>
            </NativeSelect>
          )}
          {filterRating && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => updateReviewQuery({ rating: null, page: 1 })}
            >
              ล้างตัวกรอง ({filterRating} ดาว) ✕
            </Button>
          )}
        </div>

        {enrolled && !submitSuccess && (
          <Button
            type="button"
            onClick={() => setShowForm(!showForm)}
          >
            {showForm ? 'ยกเลิก' : 'เขียนรีวิว'}
          </Button>
        )}
      </div>
      )}

      {/* Review Form */}
      {showForm && (
        <form
          className="mb-6"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSubmit();
          }}
        >
          <Card>
            <CardHeader>
              <CardTitle>เขียนรีวิวคอร์สนี้</CardTitle>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field data-invalid={Boolean(submitError && formRating === 0) || undefined}>
                  <FieldLabel asChild id={ratingLabelId}><span>คะแนน *</span></FieldLabel>
                  <StarRating rating={formRating} interactive onChange={setFormRating} labelledBy={ratingLabelId} />
                  {formRating === 0 ? (
                    <p className="text-caption text-muted-foreground">กรุณาเลือกคะแนน 1–5 ดาวก่อนส่งรีวิว</p>
                  ) : null}
                </Field>
                <Field>
                  <FieldLabel htmlFor="course-review-comment">ความคิดเห็น</FieldLabel>
                  <Textarea
                    id="course-review-comment"
                    value={formComment}
                    onChange={(e) => setFormComment(e.target.value)}
                    placeholder="แชร์ประสบการณ์การเรียนของคุณ..."
                    rows={4}
                  />
                </Field>
                {submitError && (
                  <Alert variant="destructive">
                    <AlertTitle>ส่งรีวิวไม่สำเร็จ</AlertTitle>
                    <AlertDescription>{submitError}</AlertDescription>
                  </Alert>
                )}
              </FieldGroup>
            </CardContent>
            <CardFooter>
              <Button
                type="submit"
                disabled={submitting || formRating === 0}
                aria-busy={submitting}
              >
                {submitting && <Spinner data-icon="inline-start" aria-hidden="true" />}
                {submitting ? 'กำลังส่ง...' : 'ส่งรีวิว'}
              </Button>
            </CardFooter>
          </Card>
        </form>
      )}

      {submitSuccess && (
        <Alert className="mb-5" role="status">
          <AlertTitle>ส่งรีวิวแล้ว</AlertTitle>
          <AlertDescription>ขอบคุณสำหรับรีวิวของคุณ!</AlertDescription>
        </Alert>
      )}

      {/* Reviews List */}
      {showSkeleton ? (
        <div className="divide-y" role="status" aria-label="กำลังโหลดรีวิว">
          {Array.from({ length: 2 }).map((_, index) => (
            <div key={index} className="grid gap-4 py-7 first:pt-2">
              <Skeleton className="h-4 w-24" />
              <div className="grid gap-2">
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-5 w-3/4" />
              </div>
              <div className="flex items-center gap-3">
                <Skeleton className="size-8 rounded-full" />
                <div className="grid gap-1.5">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-3.5 w-24" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : fetchError ? (
        <Alert variant="destructive">
          <AlertTitle>โหลดรีวิวไม่สำเร็จ</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{fetchError}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => void reloadReviews()}>
              ลองโหลดรีวิวอีกครั้ง
            </Button>
          </AlertDescription>
        </Alert>
      ) : reviews.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <MessageSquare aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>{filterRating ? 'ไม่พบรีวิวที่ตรงกับตัวกรอง' : 'ยังไม่มีรีวิว'}</EmptyTitle>
            <EmptyDescription>
              {filterRating ? 'ลองล้างตัวกรองเพื่อดูรีวิวทั้งหมด' : 'รีวิวแรกจะช่วยให้ผู้เรียนคนอื่นตัดสินใจได้ง่ายขึ้น'}
            </EmptyDescription>
          </EmptyHeader>
          {enrolled && !submitSuccess && (
            <EmptyContent>
              <Button type="button" onClick={() => setShowForm(true)}>เป็นคนแรกที่รีวิว</Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <div className="divide-y">
          {reviews.map(review => (
            <article key={review.id} className="grid gap-4 py-7 first:pt-2">
              <StarRating rating={review.rating} />
              {review.comment && <p className="text-base leading-8 whitespace-pre-wrap wrap-anywhere sm:text-lg">{review.comment}</p>}
              <footer className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar><AvatarFallback>{review.displayName?.charAt(0)?.toUpperCase() || '?'}</AvatarFallback></Avatar>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm font-medium wrap-anywhere">{review.displayName}</strong>
                      {review.isVerified && <Badge variant="secondary">ผู้เรียนจริง</Badge>}
                    </div>
                    <p className="mt-1 text-caption text-muted-foreground tabular-nums">{formatDate(review.createdAt)}</p>
                  </div>
                </div>
              </footer>
            </article>
          ))}
        </div>
      )}

      {/* Pagination */}
      {pagination && pagination.totalPages > 1 && (
        <Pagination className="mt-6" aria-label="หน้ารีวิว">
          <PaginationContent>
            <PaginationItem>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => updateReviewQuery({ page: Math.max(1, currentPage - 1) })}
                disabled={currentPage === 1}
              >
                ก่อนหน้า
              </Button>
            </PaginationItem>
            <PaginationItem>
              <span className="px-2 text-sm text-muted-foreground tabular-nums" aria-current="page">
                หน้า {currentPage} จาก {pagination.totalPages}
              </span>
            </PaginationItem>
            <PaginationItem>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => updateReviewQuery({
                  page: Math.min(pagination.totalPages, currentPage + 1),
                })}
                disabled={currentPage === pagination.totalPages}
              >
                ถัดไป
              </Button>
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      )}
      </div>
    </div>
  );
}
