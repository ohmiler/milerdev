'use client';

import { createContext, useContext, useState, useCallback } from 'react';
import Link from 'next/link';
import { useSession } from '@/lib/auth-client';
import { Award, BookOpen, CircleCheck, CirclePlay, Clock, Infinity as InfinityIcon, MonitorSmartphone } from 'lucide-react';
import EnrollButton from '@/components/course/EnrollButton';
import MobileActionBar from '@/components/layout/MobileActionBar';
import CourseLessonList from '@/components/course/CourseLessonList';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import PromotionCountdown from '@/components/promotion/PromotionCountdown';
import { Progress } from '@/components/ui/progress';
import type { CourseDecisionFacts } from '@/lib/commerce/course-decision-facts';
import { formatCourseDuration } from '@/lib/courses/duration';
import { formatPromotionEnd } from '@/lib/courses/promotion-display';
import type { CourseLearning } from '@/lib/learning/dashboard';

export type EnrollmentStatus = 'checking' | 'enrolled' | 'not-enrolled';

// Shared enrollment context
const EnrollmentContext = createContext<{
  status: EnrollmentStatus;
  isEnrolled: boolean;
  // Where an enrolled learner stands, when the enrollment check could tell.
  learning: CourseLearning | null;
  setEnrollmentStatus: (status: EnrollmentStatus) => void;
  setLearning: (learning: CourseLearning | null) => void;
}>({ status: 'checking', isEnrolled: false, learning: null, setEnrollmentStatus: () => {}, setLearning: () => {} });

export function useEnrollment() {
  return useContext(EnrollmentContext);
}

/** Hides the bundle upsell under the purchase card once the learner is enrolled (or while checking a signed-in session). */
export function CoursePurchaseUpsellGate({ children }: { children: React.ReactNode }) {
  const { status } = useEnrollment();
  const sessionStatus = useSession()?.status ?? 'unauthenticated';
  if (status === 'enrolled' || (status === 'checking' && sessionStatus === 'authenticated')) {
    return null;
  }
  return <>{children}</>;
}

// Provider that wraps the course detail section
export function CourseDetailProvider({
  children,
  initialStatus = 'checking',
}: {
  children: React.ReactNode;
  initialStatus?: EnrollmentStatus;
}) {
  const [status, setEnrollmentStatus] = useState<EnrollmentStatus>(initialStatus);
  const [learning, setLearning] = useState<CourseLearning | null>(null);
  return (
    <EnrollmentContext.Provider value={{
      status,
      isEnrolled: status === 'enrolled',
      learning,
      setEnrollmentStatus,
      setLearning,
    }}>
      {children}
    </EnrollmentContext.Provider>
  );
}

// What the learner's button says: resume, start, or review once the course is finished.
function describeLearnerAction(learning: CourseLearning | null, fallback: string) {
  if (!learning) return fallback;
  if (learning.completed) return 'ทบทวนบทเรียน';
  if (learning.continuation === 'resume') return 'เรียนต่อ';
  if (learning.continuation === 'start') return 'เริ่มเรียน';
  return fallback;
}

// What the purchase card promises, from the course's own facts (ADR 0022).
function describeIncluded(decisionFacts: CourseDecisionFacts) {
  const { lessonCount, knownDurationSeconds } = decisionFacts.evidence;
  const duration = formatCourseDuration(knownDurationSeconds);
  return [
    lessonCount > 0
      ? { icon: BookOpen, text: duration ? `วิดีโอ ${lessonCount} บท รวม ${duration}` : `วิดีโอ ${lessonCount} บท` }
      : null,
    { icon: InfinityIcon, text: decisionFacts.price.isFree ? 'เรียนได้ตลอดชีพ' : 'ชำระครั้งเดียว เรียนได้ตลอดชีพ' },
    { icon: MonitorSmartphone, text: 'เรียนบนมือถือ แท็บเล็ต และคอมพิวเตอร์' },
    { icon: Award, text: 'ใบรับรองเมื่อเรียนครบทุกบท' },
  ].filter((item) => item !== null);
}

// ---

interface Lesson {
  id: string;
  title: string;
  videoDuration: number | null;
  isFreePreview: boolean | null;
  sectionId?: string | null;
  sectionTitle?: string | null;
}

interface CourseDetailClientProps {
  courseId: string;
  courseSlug: string;
  decisionFacts: CourseDecisionFacts;
  lessons?: Lesson[];
  previewLessonHref?: string | null;
  renderMode?: 'lessons' | 'button' | 'mobile-bar';
}

export default function CourseDetailClient({
  courseId,
  courseSlug,
  decisionFacts,
  lessons,
  previewLessonHref = null,
  renderMode,
}: CourseDetailClientProps) {
  const { status, isEnrolled, learning, setEnrollmentStatus, setLearning } = useEnrollment();
  const sessionStatus = useSession()?.status ?? 'unauthenticated';
  const isCheckingSignedIn = status === 'checking' && sessionStatus === 'authenticated';
  const price = decisionFacts.price.effective;
  const promoLabel = decisionFacts.promotion.label;
  const courseReady = decisionFacts.readiness === 'ready';
  const onSale = decisionFacts.promotion.isActive && !decisionFacts.price.isFree;
  const discountPercent = onSale ? decisionFacts.price.discountPercent : null;

  const handleEnrollmentChange = useCallback((enrolled: boolean, nextLearning: CourseLearning | null = null) => {
    setEnrollmentStatus(enrolled ? 'enrolled' : 'not-enrolled');
    setLearning(enrolled ? nextLearning : null);
  }, [setEnrollmentStatus, setLearning]);
  const learnerAction = describeLearnerAction(learning, decisionFacts.actions.learner.label);

  if (renderMode === 'button') {
    if (!courseReady && status !== 'enrolled') {
      return (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookOpen aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>คอร์สกำลังเตรียมเนื้อหา</EmptyTitle>
            <EmptyDescription>
            คอร์สนี้ยังไม่เปิดให้ลงทะเบียนเรียน เมื่อบทเรียนพร้อมแล้วจึงจะสามารถลงทะเบียนเรียนได้
            </EmptyDescription>
          </EmptyHeader>
          <Button type="button" disabled className="w-full">ยังไม่เปิดให้ลงทะเบียนเรียน</Button>
        </Empty>
      );
    }

    if (status === 'enrolled') {
      return (
        <div className="grid gap-4">
          <Alert variant="success">
            <CircleCheck aria-hidden="true" />
            <AlertTitle>คุณมีสิทธิ์เรียนคอร์สนี้แล้ว</AlertTitle>

          </Alert>
          {learning && learning.progress.totalLessons > 0 ? (
            <div className="grid gap-2">
              <h2 className="text-xl font-semibold">{learning.completed ? 'เรียนจบคอร์สนี้แล้ว' : 'ความคืบหน้าของคุณ'}</h2>
              <p className="flex justify-between gap-3 text-sm text-muted-foreground tabular-nums">
                <span>เรียนไปแล้ว {learning.progress.completedLessons} จาก {learning.progress.totalLessons} บท</span>
                <strong className="text-foreground">{learning.progress.percent}%</strong>
              </p>
              <Progress value={learning.progress.percent} aria-label={`ความคืบหน้าคอร์สนี้ ${learning.progress.percent}%`} />
              {learning.nextLesson ? (
                <p className="text-sm leading-6">
                  {learning.continuation === 'start' ? 'เริ่มที่' : 'ต่อจาก'} บทที่ {learning.nextLesson.position} · {learning.nextLesson.title}
                </p>
              ) : null}
            </div>
          ) : (
            <div>
              <h2 className="text-xl font-semibold">พร้อมกลับมาเรียนต่อ?</h2>
              <p className="mt-2 text-sm leading-7 text-muted-foreground">เลือกบทที่ต้องการ แล้วเรียนในจังหวะของคุณ</p>
            </div>
          )}
          <Button asChild size="lg" className="w-full">
            <Link href={decisionFacts.actions.learner.href!}>{learnerAction}</Link>
          </Button>
          <a href="#course-curriculum" className="rounded-sm text-center text-caption text-muted-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">ดูรายการบทเรียนทั้งหมด</a>
        </div>
      );
    }

    return (
      <div className="grid gap-4">
        {isCheckingSignedIn ? (
          <div className="grid gap-2" role="status" aria-live="polite">
            <p className="text-sm font-semibold text-muted-foreground">กำลังตรวจสอบสิทธิ์การเรียนของคุณ</p>
            <p className="text-sm leading-6 text-muted-foreground">ระบบกำลังตรวจสอบสถานะคอร์สนี้สำหรับบัญชีของคุณ</p>
          </div>
        ) : (
          <div className="grid gap-2">
            <p className="text-sm font-semibold text-muted-foreground">{onSale ? 'ราคาช่วงโปรโมชัน' : 'ราคาคอร์ส'}</p>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums">
              {decisionFacts.price.isFree ? (
                <strong className="font-heading text-4xl font-bold text-link">ฟรี</strong>
              ) : (
                <>
                  <strong className="font-heading text-4xl font-bold sm:text-5xl">{decisionFacts.price.effectiveFormatted}</strong>
                  {onSale && (
                    <del className="text-lg text-muted-foreground">{decisionFacts.price.regularFormatted}</del>
                  )}
                  {discountPercent ? <Badge variant="discount" className="self-center">ลด {discountPercent}%</Badge> : null}
                </>
              )}
            </div>
            {onSale && decisionFacts.promotion.endsAt ? (
              <p className="mt-1 flex items-center gap-2.5 rounded-xl bg-discount/5 px-3.5 py-2.5 text-sm text-discount" aria-live="off">
                <Clock className="size-4 shrink-0" aria-hidden="true" />
                <span>
                  โปรจบ {formatPromotionEnd(decisionFacts.promotion.endsAt)}
                  {' · '}
                  <PromotionCountdown endsAt={decisionFacts.promotion.endsAt} precision="full" className="font-semibold" />
                </span>
              </p>
            ) : promoLabel ? (
              <p className="text-sm font-medium text-link">{promoLabel}</p>
            ) : null}
          </div>
        )}

        <EnrollButton
          courseId={courseId}
          courseSlug={courseSlug}
          price={price}
          size="lg"
          onEnrollmentChange={handleEnrollmentChange}
        />

        {!isCheckingSignedIn && previewLessonHref && (
          <Button asChild variant="outline" size="lg" className="w-full">
            <Link href={previewLessonHref}><CirclePlay data-icon="inline-start" aria-hidden="true" />ดูบทเรียนแรกฟรี</Link>
          </Button>
        )}

        {!isCheckingSignedIn && (
          <>
            <p className="text-center text-sm leading-6 text-muted-foreground text-balance">
              {decisionFacts.price.isFree ? (
                'เริ่มเรียนได้ทันทีหลังลงทะเบียนเรียน'
              ) : (
                <>
                  <span className="block">จ่ายด้วยบัตรหรือ PromptPay</span>
                  <span className="block">ได้เรียนทันทีหลังชำระสำเร็จ</span>
                </>
              )}
            </p>
            <ul aria-label="สิ่งที่ได้ในคอร์สนี้" className="grid gap-2.5 border-t pt-4 text-sm leading-6">
              {describeIncluded(decisionFacts).map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-3"><Icon className="mt-0.5 size-4 shrink-0 text-link" aria-hidden="true" />{text}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    );
  }

  if (renderMode === 'mobile-bar') {
    if (status === 'checking' || (!courseReady && status !== 'enrolled')) return null;

    return isEnrolled ? (
      <MobileActionBar
        targetId="course-action"
        summary={learning && learning.progress.totalLessons > 0 ? `เรียนไปแล้ว ${learning.progress.percent}%` : 'คุณมีสิทธิ์เรียนคอร์สนี้แล้ว'}
        actionLabel={learnerAction}
        href={decisionFacts.actions.learner.href!}
        hiddenFrom="lg"
      />
    ) : (
      <MobileActionBar
        targetId="course-action"
        summary={decisionFacts.price.isFree ? 'ฟรี' : decisionFacts.price.effectiveFormatted}
        regular={onSale ? decisionFacts.price.regularFormatted : null}
        hint={onSale && decisionFacts.promotion.endsAt
          ? `${discountPercent ? `ลด ${discountPercent}% ` : ''}ถึง ${formatPromotionEnd(decisionFacts.promotion.endsAt)}`
          : promoLabel}
        actionLabel={decisionFacts.actions.member.label}
        href="#course-action"
        hiddenFrom="lg"
      />
    );
  }

  // Render the lesson list (for main content)
  if (lessons) {
    return (
      <CourseLessonList
        lessons={lessons}
        courseSlug={courseSlug}
        courseId={courseId}
        isEnrolled={isEnrolled}
      />
    );
  }

  return null;
}
