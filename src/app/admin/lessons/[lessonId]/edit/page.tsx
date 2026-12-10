'use client';

import { ArrowLeft, BookOpen, Presentation, Save } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';

import LessonTeachingGuideEditor from '@/components/admin/LessonTeachingGuideEditor';

import { AdminConfirmActionDialog } from '@/components/admin/ui/AdminConfirmActionDialog';
import {
  AdminErrorState,
  AdminLoadingState,
  AdminMetricCard,
  AdminPageHeader,
  AdminPendingLabel,
  AdminSection,
  AdminStatusBadge,
} from '@/components/admin/ui/AdminOperations';
import { useUnsavedChangesGuard } from '@/components/admin/useUnsavedChangesGuard';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { showToast } from '@/components/ui/Toast';
import { formatLessonPosition } from '@/lib/courses/lesson-position';
import { parseDurationInput } from '@/lib/format';
import { loadErrorMessage, useLoad } from '@/lib/hooks/use-load';

const RichTextEditor = dynamic(() => import('@/components/admin/RichTextEditor'), {
  ssr: false,
  loading: () => (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <Skeleton className="h-14 w-full rounded-none" />
      <div className="grid min-h-[200px] content-start gap-3 p-4">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  ),
});

interface Lesson {
  id: string;
  title: string;
  content: string | null;
  videoUrl: string | null;
  videoDuration: number | null;
  orderIndex: number | null;
  isFreePreview: boolean | null;
  courseId: string;
}

interface LessonFormState {
  title: string;
  content: string;
  videoUrl: string;
  videoDuration: string;
  isFreePreview: boolean;
}

function normalizeRichHtml(html: string): string {
  const trimmed = html.trim();
  return trimmed === '<p></p>' ? '' : trimmed;
}

function serializeLessonSnapshot(form: LessonFormState): string {
  return JSON.stringify({
    ...form,
    content: normalizeRichHtml(form.content),
  });
}

export default function EditLessonPage() {
  const router = useRouter();
  const { lessonId } = useParams<{ lessonId: string }>();
  const [activeTab, setActiveTab] = useState<'learner' | 'teaching'>('learner');
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [formData, setFormData] = useState<LessonFormState>({
    title: '',
    content: '',
    videoUrl: '',
    videoDuration: '0:00',
    isFreePreview: false,
  });
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  const [placement, setPlacement] = useState<{ position: number | null; lessonCount: number | null; sectionTitle: string | null }>({
    position: null,
    lessonCount: null,
    sectionTitle: null,
  });

  const lessonUrl = `/api/admin/lessons/${lessonId}`;
  const { loading, error, reload } = useLoad(lessonUrl, async (signal) => {
    const response = await fetch(lessonUrl, { signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'ไม่พบบทเรียน');
    const loadedLesson = data.lesson as Lesson;
    setLesson(loadedLesson);
    setPlacement({
      position: typeof data.position === 'number' ? data.position : null,
      lessonCount: typeof data.lessonCount === 'number' ? data.lessonCount : null,
      sectionTitle: typeof data.sectionTitle === 'string' ? data.sectionTitle : null,
    });
    const totalSeconds = loadedLesson.videoDuration || 0;
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    const loadedForm: LessonFormState = {
      title: loadedLesson.title,
      content: loadedLesson.content || '',
      videoUrl: loadedLesson.videoUrl || '',
      videoDuration: `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`,
      isFreePreview: loadedLesson.isFreePreview || false,
    };
    setFormData(loadedForm);
    setSavedSnapshot(serializeLessonSnapshot(loadedForm));
  });
  const loadError = loadErrorMessage(error, 'โหลดข้อมูลบทเรียนไม่สำเร็จ');

  const currentSnapshot = useMemo(() => serializeLessonSnapshot(formData), [formData]);
  const isDirty = savedSnapshot !== null && currentSnapshot !== savedSnapshot;
  const { pendingHref, stay, leave } = useUnsavedChangesGuard(isDirty, (href) => router.push(href));

  const hasTitle = Boolean(formData.title.trim());
  const hasVideo = Boolean(formData.videoUrl.trim());
  const hasContent = Boolean(formData.content.trim().replace(/<[^>]*>/g, ''));
  const durationLabel = formData.videoDuration.trim() || '0:00';
  const orderLabel = formatLessonPosition(placement.position, placement.lessonCount);
  const checklist = useMemo(() => [
    { label: 'ชื่อบทเรียน', ready: hasTitle, hint: hasTitle ? 'พร้อมแสดงในสารบัญ' : 'ควรใส่ชื่อให้ชัดเจน' },
    { label: 'เนื้อหา', ready: hasContent, hint: hasContent ? 'มีรายละเอียดประกอบ' : 'เพิ่มคำอธิบายหรือเอกสารประกอบ' },
    { label: 'วิดีโอ', ready: hasVideo, hint: hasVideo ? 'เชื่อมแหล่งวิดีโอแล้ว' : 'ยังไม่มีแหล่งวิดีโอ' },
    { label: 'ความยาว (นาที)', ready: durationLabel !== '0:00' && durationLabel !== '0', hint: durationLabel !== '0:00' && durationLabel !== '0' ? 'ตั้งค่าแล้ว' : 'ช่วยผู้เรียนวางแผนเวลา' },
  ], [durationLabel, hasContent, hasTitle, hasVideo]);
  const readyCount = checklist.filter((item) => item.ready).length;
  const readinessPercent = Math.round((readyCount / checklist.length) * 100);

  const savingRef = useRef(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!lessonId || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError('');
    try {
      const durationInSeconds = parseDurationInput(formData.videoDuration);
      const response = await fetch(`/api/admin/lessons/${lessonId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, videoDuration: durationInSeconds }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'บันทึกบทเรียนไม่สำเร็จ');
      setSavedSnapshot(serializeLessonSnapshot(formData));
      showToast('บันทึกบทเรียนสำเร็จ', 'success');
      if (lesson?.courseId) router.push(`/admin/courses/${lesson.courseId}/lessons`);
    } catch (caughtError) {
      setSaveError(caughtError instanceof Error ? caughtError.message : 'บันทึกบทเรียนไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (loading) return <AdminLoadingState title="กำลังโหลดบทเรียน" />;
  if (!lesson) return <AdminErrorState description={loadError || 'ไม่พบบทเรียน'} action={<Button variant="outline" onClick={() => void reload()}>ลองใหม่</Button>} />;

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-6">
      <AdminPageHeader
        eyebrow="แก้ไขบทเรียน"
        title={formData.title || 'แก้ไขบทเรียน'}
        description="ปรับชื่อ เนื้อหา แหล่งวิดีโอ ความยาว และสิทธิ์บทเรียนทดลอง ก่อนกลับไปจัดลำดับในสารบัญ"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline">
              <Link href={`/admin/lessons/${lesson.id}/present`} target="_blank" rel="noopener noreferrer">
                <Presentation data-icon="inline-start" aria-hidden />
                เปิดจอช่วยสอน
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/admin/courses/${lesson.courseId}/lessons`}>
                <ArrowLeft data-icon="inline-start" aria-hidden />
                กลับไปจัดการบทเรียน
              </Link>
            </Button>
          </div>
        }
        meta={
          <AdminStatusBadge tone={isDirty ? 'warning' : 'success'}>
            {isDirty ? 'มีการแก้ไขที่ยังไม่บันทึก' : 'บันทึกครบแล้ว'}
          </AdminStatusBadge>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminMetricCard label="ลำดับ" value={orderLabel} detail={placement.sectionTitle ? `หมวด ${placement.sectionTitle}` : 'ตำแหน่งในสารบัญ'} />
        <AdminMetricCard label="แหล่งวิดีโอ" value={hasVideo ? 'พร้อม' : 'ยังไม่มี'} tone={hasVideo ? 'success' : 'warning'} detail={hasVideo ? 'เชื่อมแหล่งวิดีโอแล้ว' : 'ควรเพิ่มแหล่งวิดีโอ'} />
        <AdminMetricCard label="ความยาว (นาที)" value={durationLabel} tone="info" detail="แสดงให้ผู้เรียนวางแผนเวลา" />
        <AdminMetricCard label="บทเรียนทดลอง" value={formData.isFreePreview ? 'เปิด' : 'เฉพาะผู้เรียน'} tone={formData.isFreePreview ? 'warning' : 'neutral'} detail={formData.isFreePreview ? 'เปิดให้ดูได้ก่อนลงทะเบียนเรียน' : 'จำกัดเฉพาะผู้เรียนที่มีสิทธิ์'} />
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b pb-3" role="tablist" aria-label="โหมดแก้ไขบทเรียน">
        <Button
          type="button"
          role="tab"
          aria-selected={activeTab === 'learner'}
          variant={activeTab === 'learner' ? 'default' : 'outline'}
          onClick={() => setActiveTab('learner')}
        >
          <BookOpen data-icon="inline-start" aria-hidden />
          เนื้อหาผู้เรียน
        </Button>
        <Button
          type="button"
          role="tab"
          aria-selected={activeTab === 'teaching'}
          variant={activeTab === 'teaching' ? 'default' : 'outline'}
          onClick={() => setActiveTab('teaching')}
        >
          <Presentation data-icon="inline-start" aria-hidden />
          สคริปต์ &amp; เตรียมสอน (เฉพาะผู้สอน)
        </Button>
      </div>

      {activeTab === 'teaching' ? (
        <LessonTeachingGuideEditor
          lessonId={lesson.id}
          lessonTitle={formData.title || lesson.title}
          onApplyLearnerNotes={(html) => {
            setFormData((previous) => ({
              ...previous,
              content: previous.content.trim()
                ? `${previous.content}\n${html}`
                : html,
            }));
            setActiveTab('learner');
          }}
        />
      ) : (
      <>
      {saveError ? <Alert variant="destructive"><AlertTitle>บันทึกไม่สำเร็จ</AlertTitle><AlertDescription>{saveError}</AlertDescription></Alert> : null}

      <form id="lesson-edit-form" onSubmit={handleSubmit} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid gap-6">
          <AdminSection title="เนื้อหาหลักของบทเรียน" description="ชื่อและรายละเอียดควรช่วยให้ผู้เรียนเข้าใจว่าจะได้ทำอะไรในบทนี้">
            <FieldGroup>
              <Field><FieldLabel htmlFor="lesson-title">ชื่อบทเรียน *</FieldLabel><Input id="lesson-title" value={formData.title} onChange={(event) => setFormData((previous) => ({ ...previous, title: event.target.value }))} required placeholder="เช่น State, Props และการจัดการ Component" /><FieldDescription>ใช้ชื่อที่สแกนง่ายเมื่ออยู่ในสารบัญ</FieldDescription></Field>
              <Field><FieldLabel id="lesson-content-label">เนื้อหาบทเรียน</FieldLabel><RichTextEditor labelledBy="lesson-content-label" content={formData.content} onChange={(content) => setFormData((previous) => ({ ...previous, content }))} /><FieldDescription>ใส่สรุปเนื้อหา ตัวอย่างโค้ด ลิงก์ประกอบ หรือโจทย์ฝึกหัด</FieldDescription></Field>
            </FieldGroup>
          </AdminSection>

          <AdminSection title="วิดีโอและการเข้าถึง" description="ตั้งค่าแหล่งวิดีโอ ความยาว และสิทธิ์บทเรียนทดลองให้ตรงกับประสบการณ์เรียนจริง">
            <FieldGroup>
              <Field><FieldLabel htmlFor="lesson-video">แหล่งวิดีโอ</FieldLabel><Input id="lesson-video" value={formData.videoUrl} onChange={(event) => setFormData((previous) => ({ ...previous, videoUrl: event.target.value }))} placeholder="Bunny Video GUID หรือ Embed URL" /><FieldDescription>รองรับแหล่งวิดีโอที่ตัวเล่นวิดีโอของคอร์สใช้งานอยู่</FieldDescription></Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field><FieldLabel htmlFor="lesson-duration">ความยาว (นาที)</FieldLabel><Input id="lesson-duration" value={formData.videoDuration} onChange={(event) => { if (/^[0-9:.]*$/.test(event.target.value)) setFormData((previous) => ({ ...previous, videoDuration: event.target.value })); }} placeholder="10:30 หรือ 1:05:30" /><FieldDescription>รูปแบบ นาที:วินาที หรือ ชม.:นาที:วินาที เช่น 10:30, 1:05:30</FieldDescription></Field>
                <Field orientation="horizontal" className="rounded-xl border p-4"><div className="flex-1"><FieldLabel htmlFor="lesson-preview">บทเรียนทดลอง</FieldLabel><FieldDescription>เปิดให้ดูได้ก่อนลงทะเบียนเรียน</FieldDescription></div><Switch id="lesson-preview" checked={formData.isFreePreview} onCheckedChange={(checked) => setFormData((previous) => ({ ...previous, isFreePreview: checked }))} /></Field>
              </div>
            </FieldGroup>
          </AdminSection>
        </div>

        <aside className="lg:sticky lg:top-24">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>{readinessPercent}% พร้อมใช้งาน</CardTitle>
                <AdminStatusBadge tone={isDirty ? 'warning' : 'success'}>
                  {isDirty ? 'ยังไม่บันทึก' : 'ล่าสุดแล้ว'}
                </AdminStatusBadge>
              </div>
              <CardDescription>{formData.title || 'ยังไม่มีชื่อบทเรียน'}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5">
              <Progress value={readinessPercent} aria-label={`ความพร้อม ${readinessPercent}%`} />
              <div className="grid gap-3">{checklist.map((item) => <div key={item.label} className="grid grid-cols-[1fr_auto] gap-2"><div><div className="text-sm font-medium">{item.label}</div><div className="mt-1 text-xs text-muted-foreground">{item.hint}</div></div><AdminStatusBadge tone={item.ready ? 'success' : 'neutral'}>{item.ready ? 'พร้อม' : 'ยังไม่พร้อม'}</AdminStatusBadge></div>)}</div>
              <Button type="submit" disabled={saving} size="lg">{saving ? <AdminPendingLabel>กำลังบันทึก</AdminPendingLabel> : <><Save data-icon="inline-start" aria-hidden />บันทึกการแก้ไข</>}</Button>
              <Button asChild variant="outline"><Link href={`/admin/courses/${lesson.courseId}/lessons`}>ยกเลิกและกลับไปสารบัญ</Link></Button>
            </CardContent>
          </Card>
        </aside>
      </form>
      </>
      )}

      <AdminConfirmActionDialog
        open={pendingHref !== null}
        title="ออกจากหน้านี้โดยไม่บันทึก"
        description="การแก้ไขบทเรียนที่ทำไว้ยังไม่ได้บันทึกและจะหายไปถ้าออกจากหน้านี้"
        confirmLabel="ออกโดยไม่บันทึก"
        cancelLabel="อยู่ต่อ"
        onConfirm={leave}
        onOpenChange={(open) => { if (!open) stay(); }}
      />
    </div>
  );
}
