import 'server-only';

import { z } from 'zod';
import { DEFAULT_PRE_RECORD_CHECKLIST } from '@/lib/courses/teaching-guide';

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
