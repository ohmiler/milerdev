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
