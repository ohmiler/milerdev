'use client';

import {
  ArrowDown,
  ArrowUp,
  ClipboardCopy,
  FileDown,
  GitBranch,
  Monitor,
  Plus,
  Presentation,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';

import {
  AdminErrorState,
  AdminLoadingState,
  AdminPendingLabel,
  AdminSection,
  AdminStatusBadge,
} from '@/components/admin/ui/AdminOperations';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { showToast } from '@/components/ui/Toast';
import {
  buildLearnerNotesFromGuide,
  createEmptyTeachingGuide,
  DEFAULT_PRE_RECORD_CHECKLIST,
  formatMarkersExportText,
  formatMarkerTimestamp,
  LESSON_PRODUCTION_STATUS_META,
  LESSON_PRODUCTION_STATUS_ORDER,
  RECORDING_MARKER_META,
  type LessonProductionStatus,
  type TeachingGuidePayload,
  type TeachingScriptStep,
} from '@/lib/courses/teaching-guide';
import { loadErrorMessage, useLoad } from '@/lib/hooks/use-load';

interface LessonTeachingGuideEditorProps {
  lessonId: string;
  lessonTitle: string;
  onApplyLearnerNotes?: (html: string) => void;
}

function makeStepId(): string {
  return `step-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function LessonTeachingGuideEditor({
  lessonId,
  lessonTitle,
  onApplyLearnerNotes,
}: LessonTeachingGuideEditorProps) {
  const [guide, setGuide] = useState<TeachingGuidePayload>(() => createEmptyTeachingGuide(lessonId));
  const [checklistInput, setChecklistInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const savingRef = useRef(false);

  const guideUrl = `/api/admin/lessons/${lessonId}/teaching-guide`;
  const { loading, error, reload } = useLoad(guideUrl, async (signal) => {
    const response = await fetch(guideUrl, { signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'โหลดข้อมูลเตรียมสอนไม่สำเร็จ');
    if (data.guide) {
      setGuide(data.guide as TeachingGuidePayload);
    }
  });
  const loadError = loadErrorMessage(error, 'โหลดข้อมูลเตรียมสอนไม่สำเร็จ');

  const updateStep = (stepId: string, patch: Partial<TeachingScriptStep>) => {
    setGuide((prev) => ({
      ...prev,
      scriptSteps: prev.scriptSteps.map((step) => (step.id === stepId ? { ...step, ...patch } : step)),
    }));
  };

  const addStep = () => {
    setGuide((prev) => ({
      ...prev,
      scriptSteps: [
        ...prev.scriptSteps,
        {
          id: makeStepId(),
          title: `ขั้นตอนที่ ${prev.scriptSteps.length + 1}`,
          slidePoints: '',
          talkingPoints: '',
          screenCue: '',
          command: '',
          codeSnippet: '',
          codeLanguage: 'ts',
        },
      ],
    }));
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    setGuide((prev) => {
      if (targetIndex < 0 || targetIndex >= prev.scriptSteps.length) return prev;
      const next = [...prev.scriptSteps];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return { ...prev, scriptSteps: next };
    });
  };

  const removeStep = (stepId: string) => {
    setGuide((prev) => ({
      ...prev,
      scriptSteps: prev.scriptSteps.filter((step) => step.id !== stepId),
    }));
  };

  const addChecklistItem = () => {
    const value = checklistInput.trim();
    if (!value) return;
    setGuide((prev) => ({
      ...prev,
      preRecordChecklist: [...prev.preRecordChecklist, value],
    }));
    setChecklistInput('');
  };

  const removeChecklistItem = (index: number) => {
    setGuide((prev) => ({
      ...prev,
      preRecordChecklist: prev.preRecordChecklist.filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError('');
    try {
      const response = await fetch(guideUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productionStatus: guide.productionStatus,
          targetDurationMinutes: guide.targetDurationMinutes,
          gitBranch: guide.gitBranch,
          hook: guide.hook,
          scriptSteps: guide.scriptSteps,
          preRecordChecklist: guide.preRecordChecklist,
          recordingMarkers: guide.recordingMarkers,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'บันทึกสคริปต์ไม่สำเร็จ');
      if (data.guide) setGuide(data.guide as TeachingGuidePayload);
      showToast('บันทึกสคริปต์และข้อมูลเตรียมสอนแล้ว', 'success');
    } catch (caughtError) {
      setSaveError(caughtError instanceof Error ? caughtError.message : 'บันทึกสคริปต์ไม่สำเร็จ');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleCopyMarkers = async () => {
    if (guide.recordingMarkers.length === 0) return;
    try {
      await navigator.clipboard.writeText(formatMarkersExportText(lessonTitle, guide.recordingMarkers));
      showToast('คัดลอกรายการจุดตัดต่อแล้ว', 'success');
    } catch {
      showToast('คัดลอกไม่สำเร็จ', 'error');
    }
  };

  const handleApplyToLearnerContent = () => {
    if (!onApplyLearnerNotes) return;
    const generated = buildLearnerNotesFromGuide(guide);
    if (!generated.trim()) {
      showToast('กรุณาเพิ่ม Hook หรือขั้นตอนการสอนก่อนสร้างสรุป', 'error');
      return;
    }
    onApplyLearnerNotes(generated);
    showToast('ส่งสรุปจากสคริปต์ไปที่แท็บเนื้อหาผู้เรียนแล้ว (อย่าลืมกดบันทึกบทเรียน)', 'success');
  };

  if (loading) return <AdminLoadingState title="กำลังโหลดข้อมูลเตรียมสอน" />;
  if (error) {
    return (
      <AdminErrorState
        description={loadError}
        action={<Button variant="outline" onClick={() => void reload()}>ลองใหม่</Button>}
      />
    );
  }

  const statusMeta = LESSON_PRODUCTION_STATUS_META[guide.productionStatus];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="grid gap-6">
        {saveError ? (
          <Alert variant="destructive">
            <AlertTitle>บันทึกข้อมูลเตรียมสอนไม่สำเร็จ</AlertTitle>
            <AlertDescription>{saveError}</AlertDescription>
          </Alert>
        ) : null}

        <AdminSection
          title="ข้อมูลการผลิตบทเรียน (เฉพาะผู้สอน)"
          description="ข้อมูลในแท็บนี้เก็บแยกจากหน้าเรียนของลูกค้า ใช้ติดตามสถานะการอัดและเปิดใช้งานในจอช่วยสอน"
        >
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field>
                <FieldLabel htmlFor="teaching-status">สถานะการผลิต</FieldLabel>
                <NativeSelect
                  id="teaching-status"
                  value={guide.productionStatus}
                  onChange={(event) =>
                    setGuide((prev) => ({
                      ...prev,
                      productionStatus: event.target.value as LessonProductionStatus,
                    }))
                  }
                >
                  {LESSON_PRODUCTION_STATUS_ORDER.map((status) => (
                    <NativeSelectOption key={status} value={status}>
                      {LESSON_PRODUCTION_STATUS_META[status].label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>

              <Field>
                <FieldLabel htmlFor="teaching-target-duration">เป้าความยาว (นาที)</FieldLabel>
                <Input
                  id="teaching-target-duration"
                  type="number"
                  min={1}
                  max={300}
                  value={guide.targetDurationMinutes ?? ''}
                  onChange={(event) => {
                    const value = event.target.value;
                    setGuide((prev) => ({
                      ...prev,
                      targetDurationMinutes: value === '' ? null : Number(value),
                    }));
                  }}
                  placeholder="เช่น 10"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="teaching-git-branch">Git Branch / Tag</FieldLabel>
                <Input
                  id="teaching-git-branch"
                  value={guide.gitBranch}
                  onChange={(event) => setGuide((prev) => ({ ...prev, gitBranch: event.target.value }))}
                  placeholder="เช่น 03-schema-start"
                />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="teaching-hook">Hook เปิดคลิป (30 วินาทีแรก)</FieldLabel>
              <Textarea
                id="teaching-hook"
                rows={3}
                value={guide.hook}
                onChange={(event) => setGuide((prev) => ({ ...prev, hook: event.target.value }))}
                placeholder="บทนี้แก้ปัญหาอะไร? เรียนจบแล้วผู้เรียนจะได้อะไรติดมือ?"
              />
              <FieldDescription>จะแสดงเป็นขั้นแรกสุดในจอช่วยสอน (Presenter Mode)</FieldDescription>
            </Field>
          </FieldGroup>
        </AdminSection>

        <AdminSection
          title="ขั้นตอนการสอน (Step-by-Step Script)"
          description="แบ่งเป็นขั้นสั้นๆ พร้อมประเด็นพูดและโค้ด/คำสั่งที่กด Copy ได้ทันทีระหว่างอัด"
          actions={
            <Button type="button" size="sm" onClick={addStep}>
              <Plus data-icon="inline-start" aria-hidden />
              เพิ่มขั้นตอน
            </Button>
          }
        >
          {guide.scriptSteps.length === 0 ? (
            <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              ยังไม่มีขั้นตอนการสอน กด &ldquo;เพิ่มขั้นตอน&rdquo; เพื่อเริ่มร่างโครงบทเรียน
            </div>
          ) : (
            <div className="grid gap-4">
              {guide.scriptSteps.map((step, index) => (
                <Card key={step.id}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-base">ขั้นตอนที่ {index + 1}</CardTitle>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          disabled={index === 0}
                          onClick={() => moveStep(index, -1)}
                          aria-label={`ย้ายขั้นตอนที่ ${index + 1} ขึ้น`}
                        >
                          <ArrowUp className="size-4" aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          disabled={index === guide.scriptSteps.length - 1}
                          onClick={() => moveStep(index, 1)}
                          aria-label={`ย้ายขั้นตอนที่ ${index + 1} ลง`}
                        >
                          <ArrowDown className="size-4" aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          onClick={() => removeStep(step.id)}
                          aria-label={`ลบขั้นตอนที่ ${index + 1}`}
                        >
                          <Trash2 className="size-4 text-destructive" aria-hidden />
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="grid gap-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field>
                        <FieldLabel htmlFor={`step-title-${step.id}`}>ชื่อขั้นตอน *</FieldLabel>
                        <Input
                          id={`step-title-${step.id}`}
                          value={step.title}
                          onChange={(event) => updateStep(step.id, { title: event.target.value })}
                          placeholder="เช่น สร้างตาราง bookings และ uniqueIndex"
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`step-cue-${step.id}`}>Screen Cue (สิ่งที่ต้องเปิดบนจอ)</FieldLabel>
                        <Input
                          id={`step-cue-${step.id}`}
                          value={step.screenCue ?? ''}
                          onChange={(event) => updateStep(step.id, { screenCue: event.target.value })}
                          placeholder="เช่น เปิดไฟล์ src/lib/db/schema.ts บรรทัด 40"
                        />
                      </Field>
                    </div>

                    <Field>
                      <FieldLabel htmlFor={`step-slide-points-${step.id}`}>
                        หัวข้อบนสไลด์ (คนดูเห็นบน Slide View — ใส่คีย์เวิร์ดสั้นๆ 3-4 ข้อ)
                      </FieldLabel>
                      <Textarea
                        id={`step-slide-points-${step.id}`}
                        rows={2}
                        value={step.slidePoints ?? ''}
                        onChange={(event) => updateStep(step.id, { slidePoints: event.target.value })}
                        placeholder={'- ตาราง workshops + bookedCount\n- ตาราง bookings + uniqueIndex กันจองซ้ำ'}
                      />
                    </Field>

                    <Field>
                      <FieldLabel htmlFor={`step-points-${step.id}`}>
                        สคริปต์พูด (เห็นเฉพาะผู้สอนใน Presenter Mode — ซ่อนจากสไลด์)
                      </FieldLabel>
                      <Textarea
                        id={`step-points-${step.id}`}
                        rows={3}
                        value={step.talkingPoints}
                        onChange={(event) => updateStep(step.id, { talkingPoints: event.target.value })}
                        placeholder={'- อธิบายว่าทำไมต้องกันจองซ้ำระดับ DB\n- ย้ำให้ AI รัน migration หลังแก้ schema'}
                      />
                    </Field>

                    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
                      <Field>
                        <FieldLabel htmlFor={`step-cmd-${step.id}`}>คำสั่ง Terminal (กด Copy ตอนอัด)</FieldLabel>
                        <Input
                          id={`step-cmd-${step.id}`}
                          className="font-mono text-xs"
                          value={step.command ?? ''}
                          onChange={(event) => updateStep(step.id, { command: event.target.value })}
                          placeholder="npm run db:generate"
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`step-lang-${step.id}`}>ภาษาโค้ด</FieldLabel>
                        <Input
                          id={`step-lang-${step.id}`}
                          value={step.codeLanguage ?? ''}
                          onChange={(event) => updateStep(step.id, { codeLanguage: event.target.value })}
                          placeholder="ts / sql / bash"
                        />
                      </Field>
                    </div>

                    <Field>
                      <FieldLabel htmlFor={`step-code-${step.id}`}>โค้ดตัวอย่าง (กด Copy ตอนอัด)</FieldLabel>
                      <Textarea
                        id={`step-code-${step.id}`}
                        rows={4}
                        className="font-mono text-xs"
                        value={step.codeSnippet ?? ''}
                        onChange={(event) => updateStep(step.id, { codeSnippet: event.target.value })}
                        placeholder="วาง snippet ที่ไม่อยากพิมพ์สดยาวๆ ตอนอัด"
                      />
                    </Field>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </AdminSection>

        <AdminSection
          title="เช็กลิสต์ก่อนกดอัด"
          description="รายการช่วยเตือนบนหน้าจอ Presenter Mode ก่อนเริ่มอัดทุกครั้ง"
          actions={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setGuide((prev) => ({ ...prev, preRecordChecklist: [...DEFAULT_PRE_RECORD_CHECKLIST] }))
              }
            >
              <RotateCcw data-icon="inline-start" aria-hidden />
              คืนค่าเริ่มต้น
            </Button>
          }
        >
          <div className="grid gap-3">
            <div className="flex gap-2">
              <Input
                value={checklistInput}
                onChange={(event) => setChecklistInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addChecklistItem();
                  }
                }}
                placeholder="เพิ่มรายการเช็กลิสต์ก่อนอัด..."
              />
              <Button type="button" variant="outline" onClick={addChecklistItem}>
                เพิ่ม
              </Button>
            </div>
            <ul className="grid gap-2">
              {guide.preRecordChecklist.map((item, index) => (
                <li key={`${item}-${index}`} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
                  <span>{item}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => removeChecklistItem(index)}
                    aria-label={`ลบเช็กลิสต์ ${item}`}
                  >
                    <Trash2 className="size-4 text-muted-foreground" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        </AdminSection>
      </div>

      <aside className="grid gap-4 lg:sticky lg:top-24">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>พร้อมอัดบทเรียน</CardTitle>
              <AdminStatusBadge tone={statusMeta.tone}>{statusMeta.label}</AdminStatusBadge>
            </div>
            <CardDescription>
              {guide.scriptSteps.length} ขั้นตอน
              {guide.targetDurationMinutes ? ` · เป้า ${guide.targetDurationMinutes} นาที` : ''}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {guide.gitBranch ? (
              <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 font-mono text-xs">
                <GitBranch className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate">{guide.gitBranch}</span>
              </div>
            ) : null}

            <Button type="button" size="lg" disabled={saving} onClick={() => void handleSave()}>
              {saving ? (
                <AdminPendingLabel>กำลังบันทึกสคริปต์</AdminPendingLabel>
              ) : (
                <>
                  <Save data-icon="inline-start" aria-hidden />
                  บันทึกสคริปต์
                </>
              )}
            </Button>

            <Button asChild variant="outline">
              <Link href={`/admin/lessons/${lessonId}/present`} target="_blank" rel="noopener noreferrer">
                <Presentation data-icon="inline-start" aria-hidden />
                เปิดจอช่วยสอน (แท็บใหม่)
              </Link>
            </Button>

            <Button asChild variant="outline">
              <Link href={`/admin/lessons/${lessonId}/slides`} target="_blank" rel="noopener noreferrer">
                <Monitor data-icon="inline-start" aria-hidden />
                เปิดสไลด์ฉายจอ (แท็บใหม่)
              </Link>
            </Button>

            {onApplyLearnerNotes ? (
              <Button type="button" variant="secondary" onClick={handleApplyToLearnerContent}>
                <FileDown data-icon="inline-start" aria-hidden />
                สร้างสรุปไปใส่เนื้อหาผู้เรียน
              </Button>
            ) : null}
          </CardContent>
        </Card>

        {guide.recordingMarkers.length > 0 ? (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">จุดตัดต่อล่าสุด ({guide.recordingMarkers.length})</CardTitle>
                <Button type="button" variant="outline" size="sm" onClick={() => void handleCopyMarkers()}>
                  <ClipboardCopy className="size-3.5" aria-hidden />
                  Copy
                </Button>
              </div>
            </CardHeader>
            <CardContent className="grid gap-2">
              {guide.recordingMarkers.map((marker) => (
                <div key={marker.id} className="flex items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs">
                  <div>
                    <span className="font-mono font-semibold">{formatMarkerTimestamp(marker.timeSeconds)}</span>{' '}
                    <span className="text-muted-foreground">[{RECORDING_MARKER_META[marker.kind].label}]</span>
                    {marker.note ? <div className="mt-0.5 text-muted-foreground">{marker.note}</div> : null}
                  </div>
                </div>
              ))}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive"
                onClick={() => setGuide((prev) => ({ ...prev, recordingMarkers: [] }))}
              >
                ล้างจุดตัดต่อทั้งหมด
              </Button>
            </CardContent>
          </Card>
        ) : null}
      </aside>
    </div>
  );
}
