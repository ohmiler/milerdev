import { z } from 'zod';
import type {
  LessonProductionStatus,
  RecordingMarker,
  TeachingScriptStep as BaseTeachingScriptStep,
} from '@/lib/db/schema';

export type TeachingScriptStep = BaseTeachingScriptStep & {
  /** Concise slide-only bullet keywords shown to viewers on Slide View (separate from spoken notes). */
  slidePoints?: string;
};

export type { LessonProductionStatus, RecordingMarker };

export const LESSON_PRODUCTION_STATUS_ORDER: LessonProductionStatus[] = [
  'outline',
  'scripted',
  'recorded',
  'edited',
  'published',
];

export const LESSON_PRODUCTION_STATUS_META: Record<
  LessonProductionStatus,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' }
> = {
  outline: { label: 'ร่างหัวข้อ', tone: 'neutral' },
  scripted: { label: 'เขียนสคริปต์แล้ว', tone: 'info' },
  recorded: { label: 'อัดแล้ว', tone: 'warning' },
  edited: { label: 'ตัดต่อแล้ว', tone: 'warning' },
  published: { label: 'พร้อมเรียน', tone: 'success' },
};

export const RECORDING_MARKER_META: Record<
  RecordingMarker['kind'],
  { label: string; shortKey: string; tone: 'danger' | 'warning' | 'info' | 'neutral' }
> = {
  retake: { label: 'พูดผิด / เอาใหม่', shortKey: 'R', tone: 'danger' },
  cut: { label: 'ตัดออก', shortKey: 'X', tone: 'warning' },
  highlight: { label: 'ไฮไลต์', shortKey: 'H', tone: 'info' },
  note: { label: 'โน้ต', shortKey: 'N', tone: 'neutral' },
};

export const DEFAULT_PRE_RECORD_CHECKLIST: string[] = [
  'เช็กเสียงไมค์และระดับเสียงก่อนเริ่มอัด',
  'ซูมฟอนต์ใน Editor / Terminal ให้อ่านง่าย (150%)',
  'ปิดการแจ้งเตือนบนหน้าจอทั้งหมด',
  'เช็ก Git branch ให้อยู่จุดเริ่มต้นของบทนี้',
];

const teachingScriptStepSchema = z.object({
  id: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1, 'กรุณาระบุชื่อขั้นตอน').max(200, 'ชื่อขั้นตอนยาวเกิน 200 ตัวอักษร'),
  slidePoints: z.string().max(4_000, 'หัวข้อบนสไลด์ยาวเกิน 4,000 ตัวอักษร').optional().default(''),
  talkingPoints: z.string().max(10_000, 'ประเด็นที่ต้องพูดยาวเกิน 10,000 ตัวอักษร').default(''),
  screenCue: z.string().trim().max(500, 'คำแนะนำหน้าจอยาวเกิน 500 ตัวอักษร').optional().default(''),
  command: z.string().max(2_000, 'คำสั่งยาวเกิน 2,000 ตัวอักษร').optional().default(''),
  codeSnippet: z.string().max(20_000, 'โค้ดตัวอย่างยาวเกิน 20,000 ตัวอักษร').optional().default(''),
  codeLanguage: z.string().trim().max(40).optional().default(''),
});

const recordingMarkerSchema = z.object({
  id: z.string().trim().min(1).max(64),
  timeSeconds: z.number().int().min(0).max(86_400),
  kind: z.enum(['retake', 'cut', 'highlight', 'note']),
  note: z.string().trim().max(300).optional().default(''),
});

export const updateTeachingGuideSchema = z.object({
  productionStatus: z.enum(['outline', 'scripted', 'recorded', 'edited', 'published']).default('outline'),
  targetDurationMinutes: z.preprocess(
    (val) => {
      if (val === '' || val === null || val === undefined) return null;
      if (typeof val === 'string') {
        const trimmed = val.trim();
        if (!trimmed) return null;
        return Number(trimmed);
      }
      return val;
    },
    z.number().int('เป้ายาวต้องเป็นจำนวนเต็ม').min(1, 'เป้ายาวต้องอย่างน้อย 1 นาที').max(300, 'เป้ายาวต้องไม่เกิน 300 นาที').nullable(),
  ).optional(),
  gitBranch: z.string().trim().max(120, 'ชื่อ Git branch ยาวเกิน 120 ตัวอักษร').nullish(),
  hook: z.string().max(5_000, 'Hook เปิดคลิปยาวเกิน 5,000 ตัวอักษร').nullish(),
  scriptSteps: z.array(teachingScriptStepSchema).max(50, 'ใส่ขั้นตอนได้ไม่เกิน 50 ขั้น').default([]),
  preRecordChecklist: z
    .array(z.string().trim().min(1).max(200))
    .max(20, 'เช็กลิสต์ใส่ได้ไม่เกิน 20 ข้อ')
    .default(DEFAULT_PRE_RECORD_CHECKLIST),
  recordingMarkers: z.array(recordingMarkerSchema).max(200, 'จดจุดตัดต่อได้ไม่เกิน 200 รายการ').default([]),
});

export type TeachingGuidePayload = {
  lessonId: string;
  productionStatus: LessonProductionStatus;
  targetDurationMinutes: number | null;
  gitBranch: string;
  hook: string;
  scriptSteps: TeachingScriptStep[];
  preRecordChecklist: string[];
  recordingMarkers: RecordingMarker[];
  updatedAt: string | null;
};

export function createEmptyTeachingGuide(lessonId: string): TeachingGuidePayload {
  return {
    lessonId,
    productionStatus: 'outline',
    targetDurationMinutes: 10,
    gitBranch: '',
    hook: '',
    scriptSteps: [],
    preRecordChecklist: [...DEFAULT_PRE_RECORD_CHECKLIST],
    recordingMarkers: [],
    updatedAt: null,
  };
}

export function formatMarkerTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatMarkersExportText(lessonTitle: string, markers: RecordingMarker[]): string {
  const lines = [`จุดตัดต่อบทเรียน: ${lessonTitle}`];
  for (const marker of markers) {
    const label = RECORDING_MARKER_META[marker.kind].label;
    const note = marker.note?.trim() ? ` — ${marker.note.trim()}` : '';
    lines.push(`${formatMarkerTimestamp(marker.timeSeconds)} [${label}]${note}`);
  }
  return lines.join('\n');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Builds clean student-facing HTML notes from the instructor's teaching guide so
 * the instructor doesn't have to rewrite summaries, commands, and code snippets twice.
 */
export function buildLearnerNotesFromGuide(guide: Pick<TeachingGuidePayload, 'hook' | 'gitBranch' | 'scriptSteps'>): string {
  const parts: string[] = [];

  if (guide.hook.trim()) {
    parts.push(`<h3>ภาพรวมบทเรียน</h3><p>${escapeHtml(guide.hook.trim()).replace(/\n/g, '<br />')}</p>`);
  }

  if (guide.gitBranch.trim()) {
    parts.push(`<p><strong>Git Branch / Checkpoint:</strong> <code>${escapeHtml(guide.gitBranch.trim())}</code></p>`);
  }

  if (guide.scriptSteps.length > 0) {
    parts.push('<h3>ขั้นตอนสำคัญในบทนี้</h3>');
    for (const [index, step] of guide.scriptSteps.entries()) {
      parts.push(`<h4>${index + 1}. ${escapeHtml(step.title.trim())}</h4>`);

      const bullets = step.talkingPoints
        .split('\n')
        .map((line) => line.replace(/^[-•*]\s*/, '').trim())
        .filter(Boolean);
      if (bullets.length > 0) {
        parts.push(`<ul>${bullets.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`);
      }

      if (step.command?.trim()) {
        parts.push(`<pre><code class="language-bash">${escapeHtml(step.command.trim())}</code></pre>`);
      }

      if (step.codeSnippet?.trim()) {
        const langClass = step.codeLanguage?.trim() ? ` class="language-${escapeHtml(step.codeLanguage.trim())}"` : '';
        parts.push(`<pre><code${langClass}>${escapeHtml(step.codeSnippet.trim())}</code></pre>`);
      }
    }
  }

  return parts.join('\n');
}
