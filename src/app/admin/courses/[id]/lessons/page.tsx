'use client';

import { ArrowLeft, ExternalLink, FolderPlus, ListVideo, Pencil, Plus, Users } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import DraggableLessonList, { type Lesson, type LessonSection } from '@/components/admin/DraggableLessonList';
import { AdminConfirmActionDialog } from '@/components/admin/ui/AdminConfirmActionDialog';
import {
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  AdminMetricCard,
  AdminPageHeader,
  AdminPendingLabel,
  AdminSection,
  AdminStatusBadge,
} from '@/components/admin/ui/AdminOperations';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { showToast } from '@/components/ui/Toast';
import { loadErrorMessage, useLoad } from '@/lib/hooks/use-load';

const RichTextEditor = dynamic(() => import('@/components/admin/RichTextEditor'), {
  ssr: false,
  loading: () => (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <Skeleton className="h-14 w-full rounded-none" />
      <div className="grid min-h-[200px] content-start gap-3 p-4">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  ),
});

import { parseDurationInput } from '@/lib/format';
import {
  LESSON_PRODUCTION_STATUS_META,
  LESSON_PRODUCTION_STATUS_ORDER,
} from '@/lib/courses/teaching-guide';

function toDurationSeconds(value: string) {
  return parseDurationInput(value);
}

function hasRichText(html: string): boolean {
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length > 0;
}

const emptyForm = { title: '', content: '', videoUrl: '', videoDuration: '0:00', isFreePreview: false, sectionId: '' };

// A section dialog either creates a section or renames an existing one.
type SectionDialogState = { mode: 'create' } | { mode: 'rename'; section: LessonSection };

export default function ManageLessonsPage() {
  const { id: courseId } = useParams<{ id: string }>();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [sections, setSections] = useState<LessonSection[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [confirmDiscardLessonOpen, setConfirmDiscardLessonOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Lesson | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [formData, setFormData] = useState(emptyForm);
  const [courseMeta, setCourseMeta] = useState<{ title?: string; slug?: string; status?: string } | null>(null);
  const [sectionDialog, setSectionDialog] = useState<SectionDialogState | null>(null);
  const [sectionTitle, setSectionTitle] = useState('');
  const [sectionError, setSectionError] = useState('');
  const [sectionSaving, setSectionSaving] = useState(false);
  const [sectionDeleteTarget, setSectionDeleteTarget] = useState<LessonSection | null>(null);
  const [sectionDeleteError, setSectionDeleteError] = useState('');
  const [sectionDeleting, setSectionDeleting] = useState(false);

  const lessonsUrl = `/api/admin/courses/${courseId}/lessons`;
  const { loading, error: loadFailure, reload: reloadLessons } = useLoad(
    courseId ? lessonsUrl : null,
    async (signal) => {
      const response = await fetch(lessonsUrl, { signal });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'โหลดบทเรียนไม่สำเร็จ');
      setLessons(data.lessons || []);
      setSections(data.sections || []);
    },
  );
  const loadError = loadErrorMessage(loadFailure, 'โหลดบทเรียนไม่สำเร็จ');

  // Provides course title and "view on site" link; a failure simply falls back to generic title.
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/courses/${courseId}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data?.course) {
          setCourseMeta({
            title: typeof data.course.title === 'string' ? data.course.title : undefined,
            slug: typeof data.course.slug === 'string' ? data.course.slug : undefined,
            status: typeof data.course.status === 'string' ? data.course.status : undefined,
          });
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [courseId]);

  const isAddLessonDirty = showForm && Boolean(
    formData.title.trim()
    || hasRichText(formData.content)
    || formData.videoUrl.trim()
    || (formData.videoDuration.trim() !== '' && formData.videoDuration.trim() !== '0:00')
    || formData.isFreePreview,
  );

  useEffect(() => {
    if (!isAddLessonDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isAddLessonDirty]);

  const resetForm = () => {
    setFormData(emptyForm);
    setFormError('');
    setConfirmDiscardLessonOpen(false);
    setShowForm(false);
  };

  const requestCloseLessonForm = () => {
    if (saving) return;
    if (isAddLessonDirty) {
      setConfirmDiscardLessonOpen(true);
      return;
    }
    resetForm();
  };

  const openLessonForm = () => {
    // New lessons default to the last section, which matches appending to the course.
    setFormData({ ...emptyForm, sectionId: sections.at(-1)?.id ?? '' });
    setFormError('');
    setConfirmDiscardLessonOpen(false);
    setShowForm(true);
  };

  const savingRef = useRef(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!courseId || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setFormError('');
    try {
      const { sectionId, ...lesson } = formData;
      const response = await fetch(`/api/admin/courses/${courseId}/lessons`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...lesson,
          videoDuration: toDurationSeconds(formData.videoDuration),
          // Only courses with sections need a placement; others keep appending to the end.
          ...(sections.length > 0 ? { sectionId: sectionId || null } : {}),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'เพิ่มบทเรียนไม่สำเร็จ');
      await reloadLessons();
      resetForm();
      showToast('เพิ่มบทเรียนสำเร็จ', 'success');
    } catch (caughtError) {
      setFormError(caughtError instanceof Error ? caughtError.message : 'เพิ่มบทเรียนไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const confirmDeleteLesson = async () => {
    if (!deleteTarget || !courseId) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const response = await fetch(`/api/admin/lessons/${deleteTarget.id}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'ลบบทเรียนไม่สำเร็จ');
      setDeleteTarget(null);
      await reloadLessons();
      showToast('ลบบทเรียนสำเร็จ', 'success');
    } catch (caughtError) {
      setDeleteError(caughtError instanceof Error ? caughtError.message : 'ลบบทเรียนไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setDeleting(false);
    }
  };

  const openSectionDialog = (state: SectionDialogState) => {
    setSectionTitle(state.mode === 'rename' ? state.section.title : '');
    setSectionError('');
    setSectionDialog(state);
  };

  const submitSection = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!sectionDialog || !courseId) return;
    setSectionSaving(true);
    setSectionError('');
    try {
      const isRename = sectionDialog.mode === 'rename';
      const response = await fetch(
        isRename
          ? `/api/admin/courses/${courseId}/sections/${sectionDialog.section.id}`
          : `/api/admin/courses/${courseId}/sections`,
        {
          method: isRename ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: sectionTitle }),
        },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'บันทึกหมวดไม่สำเร็จ');
      await reloadLessons();
      setSectionDialog(null);
      showToast(isRename ? 'แก้ชื่อหมวดแล้ว' : 'เพิ่มหมวดแล้ว', 'success');
    } catch (caughtError) {
      setSectionError(caughtError instanceof Error ? caughtError.message : 'บันทึกหมวดไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setSectionSaving(false);
    }
  };

  const confirmDeleteSection = async () => {
    if (!sectionDeleteTarget || !courseId) return;
    setSectionDeleting(true);
    setSectionDeleteError('');
    try {
      const response = await fetch(
        `/api/admin/courses/${courseId}/sections/${sectionDeleteTarget.id}`,
        { method: 'DELETE' },
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'ลบหมวดไม่สำเร็จ');
      setSectionDeleteTarget(null);
      await reloadLessons();
      showToast('ลบหมวดแล้ว บทเรียนยังอยู่ครบ', 'success');
    } catch (caughtError) {
      setSectionDeleteError(caughtError instanceof Error ? caughtError.message : 'ลบหมวดไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setSectionDeleting(false);
    }
  };

  const totalLessons = lessons.length;
  const lessonsWithVideo = lessons.filter((lesson) => Boolean(lesson.videoUrl)).length;
  const lessonsWithContent = lessons.filter((lesson) => Boolean(lesson.content?.trim())).length;
  const freePreviewCount = lessons.filter((lesson) => Boolean(lesson.isFreePreview)).length;
  const productionCounts = LESSON_PRODUCTION_STATUS_ORDER.map((status) => ({
    status,
    meta: LESSON_PRODUCTION_STATUS_META[status],
    count: lessons.filter((lesson) => (lesson.productionStatus ?? 'outline') === status).length,
  }));
  const sectionDeleteIndex = sectionDeleteTarget ? sections.findIndex((section) => section.id === sectionDeleteTarget.id) : -1;
  const sectionDeleteDestination = sectionDeleteIndex > 0 ? `หมวด “${sections[sectionDeleteIndex - 1].title}”` : 'กลุ่มที่ยังไม่อยู่ในหมวด';

  const hasOutlineData = lessons.length > 0 || sections.length > 0;
  const isInitialError = Boolean(loadError) && !hasOutlineData;

  if (loading && !hasOutlineData) return <AdminLoadingState title="กำลังโหลดบทเรียน" />;

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-6">
      <AdminPageHeader
        eyebrow={courseMeta?.title ? 'จัดการบทเรียน' : 'บทเรียนในคอร์ส'}
        title={courseMeta?.title || 'จัดการบทเรียน'}
        description="จัดหมวดและลำดับ เติมแหล่งวิดีโอ ตรวจเนื้อหา และกำหนดบทเรียนทดลองได้จากหน้านี้"
        actions={
          <>
            <Button asChild variant="outline"><Link href="/admin/courses"><ArrowLeft data-icon="inline-start" aria-hidden />คอร์สทั้งหมด</Link></Button>
            <Button asChild variant="outline"><Link href={`/admin/courses/${courseId}/edit`}><Pencil data-icon="inline-start" aria-hidden />แก้ไขคอร์ส</Link></Button>
            <Button asChild variant="outline"><Link href={`/admin/courses/${courseId}/enrollments`}><Users data-icon="inline-start" aria-hidden />ผู้ลงทะเบียนเรียน</Link></Button>
            {courseMeta?.status === 'published' && courseMeta.slug ? (
              <Button asChild variant="outline"><Link href={`/courses/${encodeURIComponent(courseMeta.slug)}`} target="_blank" rel="noopener noreferrer">ดูหน้าเว็บ<ExternalLink data-icon="inline-end" aria-hidden /></Link></Button>
            ) : null}
            {!isInitialError ? (
              <>
                <Button variant="outline" onClick={() => openSectionDialog({ mode: 'create' })}><FolderPlus data-icon="inline-start" aria-hidden />เพิ่มหมวด</Button>
                <Button onClick={openLessonForm}><Plus data-icon="inline-start" aria-hidden />เพิ่มบทเรียน</Button>
              </>
            ) : null}
          </>
        }
      />

      {isInitialError ? (
        <AdminErrorState
          description={loadError}
          action={<Button variant="outline" onClick={() => void reloadLessons()}>ลองใหม่</Button>}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <AdminMetricCard label="บทเรียนทั้งหมด" value={totalLessons.toLocaleString('th-TH')} detail={sections.length > 0 ? `${sections.length.toLocaleString('th-TH')} หมวด` : 'โครงสร้างในคอร์สนี้'} />
            <AdminMetricCard label="มีวิดีโอแล้ว" value={lessonsWithVideo.toLocaleString('th-TH')} tone="info" detail="พร้อมสำหรับตัวเล่นวิดีโอ" />
            <AdminMetricCard label="มีเนื้อหาแล้ว" value={lessonsWithContent.toLocaleString('th-TH')} tone="success" detail="มีรายละเอียดประกอบ" />
            <AdminMetricCard label="บทเรียนทดลอง" value={freePreviewCount.toLocaleString('th-TH')} tone="warning" detail="เปิดให้ดูได้ก่อนลงทะเบียนเรียน" />
          </div>

          {totalLessons > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-4 py-3 text-xs">
              <span className="font-medium text-muted-foreground">สถานะการผลิตบทเรียน:</span>
              {productionCounts.map(({ status, meta, count }) => (
                <AdminStatusBadge key={status} tone={count > 0 ? meta.tone : 'neutral'}>
                  {meta.label} {count.toLocaleString('th-TH')}
                </AdminStatusBadge>
              ))}
            </div>
          ) : null}

          {loadError ? (
            <AdminErrorState
              description={loadError}
              action={<Button variant="outline" onClick={() => void reloadLessons()}>ลองใหม่</Button>}
            />
          ) : null}

          <AdminSection title="โครงสร้างบทเรียน" description="ลากหรือกดลูกศรเพื่อจัดลำดับภายในหมวด เลือกหมวดจากเมนูของแต่ละบทเพื่อย้ายข้ามหมวด และแก้แหล่งวิดีโอได้ทันที">
            {!hasOutlineData ? (
              <AdminEmptyState icon={<ListVideo aria-hidden />} title="ยังไม่มีบทเรียน" description="เพิ่มบทเรียนแรกเพื่อเริ่มสร้างโครงสร้างคอร์ส" action={<Button onClick={openLessonForm}>เพิ่มบทเรียน</Button>} />
            ) : (
              <DraggableLessonList
                lessons={lessons}
                sections={sections}
                courseId={courseId || ''}
                onDelete={(id) => { setDeleteError(''); setDeleteTarget(lessons.find((lesson) => lesson.id === id) || null); }}
                onStructureChange={(outline) => { setLessons(outline.lessons); setSections(outline.sections); }}
                onRenameSection={(section) => openSectionDialog({ mode: 'rename', section })}
                onDeleteSection={(section) => { setSectionDeleteError(''); setSectionDeleteTarget(section); }}
                onLessonUpdate={(lessonId, data) => setLessons((current) => current.map((lesson) => lesson.id === lessonId ? { ...lesson, ...data } : lesson))}
              />
            )}
          </AdminSection>
        </>
      )}

      <Dialog open={showForm} onOpenChange={(open) => { if (open) setShowForm(true); else requestCloseLessonForm(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader><DialogTitle>เพิ่มบทเรียนใหม่</DialogTitle><DialogDescription>เริ่มจากชื่อบทเรียน แล้วเติมเนื้อหา แหล่งวิดีโอ ความยาว และสิทธิ์บทเรียนทดลอง</DialogDescription></DialogHeader>
          {formError ? <Alert variant="destructive"><AlertTitle>เพิ่มบทเรียนไม่สำเร็จ</AlertTitle><AlertDescription>{formError}</AlertDescription></Alert> : null}
          <form id="new-lesson-form" onSubmit={handleSubmit}>
            <FieldGroup>
              <Field><FieldLabel htmlFor="lesson-title">ชื่อบทเรียน *</FieldLabel><Input id="lesson-title" value={formData.title} onChange={(event) => setFormData((previous) => ({ ...previous, title: event.target.value }))} required placeholder="เช่น สร้างหน้าแรกด้วย Next.js" /></Field>
              {sections.length > 0 ? (
                <Field>
                  <FieldLabel htmlFor="lesson-section">หมวด</FieldLabel>
                  <NativeSelect id="lesson-section" value={formData.sectionId} onChange={(event) => setFormData((previous) => ({ ...previous, sectionId: event.target.value }))}>
                    <NativeSelectOption value="">ไม่อยู่ในหมวด</NativeSelectOption>
                    {sections.map((section) => <NativeSelectOption key={section.id} value={section.id}>{section.title}</NativeSelectOption>)}
                  </NativeSelect>
                  <FieldDescription>บทเรียนใหม่จะต่อท้ายหมวดที่เลือก</FieldDescription>
                </Field>
              ) : null}
              <Field><FieldLabel id="new-lesson-content-label">เนื้อหาบทเรียน</FieldLabel><RichTextEditor labelledBy="new-lesson-content-label" content={formData.content} onChange={(content) => setFormData((previous) => ({ ...previous, content }))} /></Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field><FieldLabel htmlFor="lesson-video">แหล่งวิดีโอ</FieldLabel><Input id="lesson-video" value={formData.videoUrl} onChange={(event) => setFormData((previous) => ({ ...previous, videoUrl: event.target.value }))} placeholder="Bunny Video GUID หรือ Embed URL" /></Field>
                <Field><FieldLabel htmlFor="lesson-duration">ความยาว (นาที)</FieldLabel><Input id="lesson-duration" value={formData.videoDuration} onChange={(event) => { if (/^[0-9:.]*$/.test(event.target.value)) setFormData((previous) => ({ ...previous, videoDuration: event.target.value })); }} placeholder="10:30 หรือ 1:05:30" /><FieldDescription>รูปแบบ นาที:วินาที หรือ ชม.:นาที:วินาที เช่น 10:30, 1:05:30</FieldDescription></Field>
              </div>
              <Field orientation="horizontal" className="rounded-xl border p-4"><div className="flex-1"><FieldLabel htmlFor="lesson-preview">บทเรียนทดลอง</FieldLabel><FieldDescription>เปิดให้ดูได้ก่อนลงทะเบียนเรียน</FieldDescription></div><Switch id="lesson-preview" checked={formData.isFreePreview} onCheckedChange={(checked) => setFormData((previous) => ({ ...previous, isFreePreview: checked }))} /></Field>
            </FieldGroup>
          </form>
          <DialogFooter><Button variant="outline" disabled={saving} onClick={requestCloseLessonForm}>ยกเลิก</Button><Button type="submit" form="new-lesson-form" disabled={saving || !formData.title.trim()}>{saving ? <AdminPendingLabel>กำลังบันทึก</AdminPendingLabel> : 'เพิ่มบทเรียน'}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <AdminConfirmActionDialog
        open={confirmDiscardLessonOpen}
        title="ปิดหน้าต่างโดยไม่บันทึกบทเรียน"
        description="ข้อมูลบทเรียนที่พิมพ์ไว้ยังไม่ได้บันทึกและจะหายไปหากปิดหน้าต่างนี้"
        confirmLabel="ปิดและทิ้งข้อมูล"
        cancelLabel="กลับไปแก้ไขต่อ"
        onConfirm={resetForm}
        onOpenChange={(open) => { if (!open) setConfirmDiscardLessonOpen(false); }}
      />

      <Dialog open={Boolean(sectionDialog)} onOpenChange={(open) => { if (!open && !sectionSaving) setSectionDialog(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{sectionDialog?.mode === 'rename' ? 'แก้ชื่อหมวด' : 'เพิ่มหมวดใหม่'}</DialogTitle>
            <DialogDescription>หมวดช่วยแบ่งบทเรียนเป็นช่วง ๆ ผู้เรียนจะเห็นชื่อหมวดเมื่อหมวดมีบทเรียนแล้ว</DialogDescription>
          </DialogHeader>
          {sectionError ? <Alert variant="destructive"><AlertTitle>บันทึกหมวดไม่สำเร็จ</AlertTitle><AlertDescription>{sectionError}</AlertDescription></Alert> : null}
          <form id="section-form" onSubmit={submitSection}>
            <Field>
              <FieldLabel htmlFor="section-title">ชื่อหมวด *</FieldLabel>
              <Input id="section-title" value={sectionTitle} onChange={(event) => setSectionTitle(event.target.value)} required maxLength={255} placeholder="เช่น พื้นฐาน JavaScript" />
            </Field>
          </form>
          <DialogFooter>
            <Button variant="outline" disabled={sectionSaving} onClick={() => setSectionDialog(null)}>ยกเลิก</Button>
            <Button type="submit" form="section-form" disabled={sectionSaving || !sectionTitle.trim()}>{sectionSaving ? <AdminPendingLabel>กำลังบันทึก</AdminPendingLabel> : 'บันทึกหมวด'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AdminConfirmActionDialog
        open={Boolean(deleteTarget)}
        title="ลบบทเรียนถาวร"
        description="การลบไม่สามารถย้อนกลับได้ และอาจกระทบความคืบหน้าของผู้เรียนที่เชื่อมกับบทนี้"
        target={deleteTarget?.title}
        confirmLabel="ลบบทเรียน"
        pending={deleting}
        pendingLabel="กำลังลบ"
        error={deleteError || undefined}
        onConfirm={() => void confirmDeleteLesson()}
        onOpenChange={(open) => { if (!open) { setDeleteTarget(null); setDeleteError(''); } }}
      />

      <AdminConfirmActionDialog
        open={Boolean(sectionDeleteTarget)}
        title="ลบหมวด"
        description={`บทเรียนในหมวดนี้จะไม่ถูกลบ แต่จะย้ายไปต่อท้าย${sectionDeleteDestination} โดยลำดับการเรียนไม่เปลี่ยน`}
        target={sectionDeleteTarget?.title}
        confirmLabel="ลบหมวด"
        pending={sectionDeleting}
        pendingLabel="กำลังลบ"
        error={sectionDeleteError || undefined}
        onConfirm={() => void confirmDeleteSection()}
        onOpenChange={(open) => { if (!open) { setSectionDeleteTarget(null); setSectionDeleteError(''); } }}
      />
    </div>
  );
}
