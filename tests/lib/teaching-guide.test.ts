import { describe, expect, it } from 'vitest';

import {
  buildLearnerNotesFromGuide,
  formatMarkersExportText,
  formatMarkerTimestamp,
} from '@/lib/courses/teaching-guide';
import { updateTeachingGuideSchema } from '@/lib/courses/teaching-guide-schema';

describe('teaching-guide helpers', () => {
  it('validates a complete teaching guide payload and coerces string duration', () => {
    const parsed = updateTeachingGuideSchema.safeParse({
      productionStatus: 'scripted',
      targetDurationMinutes: '12',
      gitBranch: 'lesson-02-schema',
      hook: 'บทนี้จะออกแบบตาราง D1 แบบปลอดภัย',
      scriptSteps: [
        {
          id: 'step-1',
          title: 'เปิดไฟล์ schema.ts',
          slidePoints: '- ตาราง workshops\n- ตาราง bookings + uniqueIndex',
          talkingPoints: '- อธิบายตาราง\n- ย้ำ uniqueIndex',
          screenCue: 'ซูมไปบรรทัดที่ 10',
          command: 'npm run db:generate',
          codeSnippet: 'export const t = 1;',
          codeLanguage: 'ts',
        },
      ],
      preRecordChecklist: ['เช็กไมค์'],
      recordingMarkers: [{ id: 'm1', timeSeconds: 95, kind: 'retake', note: 'พูดสะดุด' }],
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.targetDurationMinutes).toBe(12);
      expect(parsed.data.scriptSteps).toHaveLength(1);
    }
  });

  it('rejects invalid production status or empty step title', () => {
    const parsed = updateTeachingGuideSchema.safeParse({
      productionStatus: 'invalid_status',
      scriptSteps: [{ id: 'step-1', title: '   ', talkingPoints: '' }],
    });

    expect(parsed.success).toBe(false);
  });

  it('builds escaped learner HTML notes from hook, branch, and steps', () => {
    const html = buildLearnerNotesFromGuide({
      hook: 'เรียนรู้ <script>alert(1)</script> อย่างปลอดภัย',
      gitBranch: 'lesson-01-setup',
      scriptSteps: [
        {
          id: 's1',
          title: 'ติดตั้งแพ็กเกจ',
          talkingPoints: '- ติดตั้ง Drizzle\n• ตั้งค่า D1',
          command: 'npm install drizzle-orm',
          codeSnippet: 'const a = x < y;',
          codeLanguage: 'ts',
        },
      ],
    });

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('<code>lesson-01-setup</code>');
    expect(html).toContain('<li>ติดตั้ง Drizzle</li>');
    expect(html).toContain('<li>ตั้งค่า D1</li>');
    expect(html).toContain('<pre><code class="language-bash">npm install drizzle-orm</code></pre>');
    expect(html).toContain('<pre><code class="language-ts">const a = x &lt; y;</code></pre>');
  });

  it('formats marker timestamps and export text', () => {
    expect(formatMarkerTimestamp(5)).toBe('00:05');
    expect(formatMarkerTimestamp(125)).toBe('02:05');
    expect(formatMarkerTimestamp(3661)).toBe('1:01:01');

    const text = formatMarkersExportText('บทที่ 1', [
      { id: '1', timeSeconds: 65, kind: 'retake', note: 'พูดซ้ำ' },
      { id: '2', timeSeconds: 180, kind: 'cut' },
    ]);
    expect(text).toContain('จุดตัดต่อบทเรียน: บทที่ 1');
    expect(text).toContain('01:05 [พูดผิด / เอาใหม่] — พูดซ้ำ');
    expect(text).toContain('03:00 [ตัดออก]');
  });
});
