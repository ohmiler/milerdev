import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextResponse } from 'next/server';

const {
  requireAdminMock,
  logAuditMock,
  selectMock,
  insertMock,
} = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  logAuditMock: vi.fn(),
  selectMock: vi.fn(),
  insertMock: vi.fn(),
}));

vi.mock('@/lib/auth/helpers', () => ({
  requireAdmin: requireAdminMock,
}));

vi.mock('@/lib/auditLog', () => ({
  logAudit: logAuditMock,
}));

vi.mock('@/lib/db', () => ({
  db: {
    select: selectMock,
    insert: insertMock,
  },
}));

import { GET, PUT } from '@/app/api/admin/lessons/[lessonId]/teaching-guide/route';

function mockSelectChain(result: unknown[]) {
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        limit: vi.fn().mockResolvedValue(result),
      }),
    }),
  };
}

function mockSelectOrderChain(result: unknown[]) {
  return {
    from: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        orderBy: vi.fn().mockResolvedValue(result),
      }),
    }),
  };
}

describe('/api/admin/lessons/[lessonId]/teaching-guide', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAdminMock.mockResolvedValue({
      session: { user: { id: 'admin-1', role: 'admin', email: 'admin@milerdev.com' } },
    });
  });

  it('blocks non-admin callers on GET and PUT', async () => {
    requireAdminMock.mockResolvedValue(NextResponse.json({ error: 'Forbidden' }, { status: 403 }));

    const getRes = await GET(new Request('http://localhost/api/admin/lessons/l1/teaching-guide'), {
      params: Promise.resolve({ lessonId: 'l1' }),
    });
    const putRes = await PUT(
      new Request('http://localhost/api/admin/lessons/l1/teaching-guide', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productionStatus: 'scripted' }),
      }),
      { params: Promise.resolve({ lessonId: 'l1' }) },
    );

    expect(getRes.status).toBe(403);
    expect(putRes.status).toBe(403);
  });

  it('returns 404 when the lesson does not exist', async () => {
    selectMock.mockReturnValueOnce(mockSelectChain([]));

    const res = await GET(new Request('http://localhost/api/admin/lessons/missing/teaching-guide'), {
      params: Promise.resolve({ lessonId: 'missing' }),
    });

    expect(res.status).toBe(404);
  });

  it('returns empty default guide and lesson navigation when lesson exists without a saved guide', async () => {
    selectMock
      .mockReturnValueOnce(
        mockSelectChain([{ id: 'l2', title: 'บทที่ 2', courseId: 'c1', videoUrl: null, videoDuration: 0 }]),
      )
      .mockReturnValueOnce(mockSelectChain([]))
      .mockReturnValueOnce(
        mockSelectOrderChain([
          { id: 'l1', title: 'บทที่ 1' },
          { id: 'l2', title: 'บทที่ 2' },
          { id: 'l3', title: 'บทที่ 3' },
        ]),
      );

    const res = await GET(new Request('http://localhost/api/admin/lessons/l2/teaching-guide'), {
      params: Promise.resolve({ lessonId: 'l2' }),
    });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.exists).toBe(false);
    expect(data.lesson.title).toBe('บทที่ 2');
    expect(data.guide.productionStatus).toBe('outline');
    expect(data.guide.preRecordChecklist.length).toBeGreaterThan(0);
    expect(data.navigation).toEqual({
      position: 2,
      total: 3,
      prevLesson: { id: 'l1', title: 'บทที่ 1' },
      nextLesson: { id: 'l3', title: 'บทที่ 3' },
    });
  });

  it('rejects invalid PUT payloads with 400', async () => {
    const res = await PUT(
      new Request('http://localhost/api/admin/lessons/l1/teaching-guide', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productionStatus: 'not-a-valid-status' }),
      }),
      { params: Promise.resolve({ lessonId: 'l1' }) },
    );

    expect(res.status).toBe(400);
    expect(insertMock).not.toHaveBeenCalled();
  });

  it('upserts the teaching guide and writes an audit log on PUT', async () => {
    const now = new Date();
    selectMock
      .mockReturnValueOnce(mockSelectChain([{ id: 'l1', title: 'บทที่ 1' }]))
      .mockReturnValueOnce(
        mockSelectChain([
          {
            lessonId: 'l1',
            productionStatus: 'scripted',
            targetDurationMinutes: 12,
            gitBranch: '01-setup',
            hook: 'Hook ทดสอบ',
            scriptSteps: [{ id: 's1', title: 'ขั้นที่ 1', talkingPoints: 'พูดเรื่อง A' }],
            preRecordChecklist: ['เช็กไมค์'],
            recordingMarkers: [],
            updatedAt: now,
          },
        ]),
      );

    insertMock.mockReturnValueOnce({
      values: vi.fn().mockReturnValue({
        onConflictDoUpdate: vi.fn().mockResolvedValue(undefined),
      }),
    });

    const res = await PUT(
      new Request('http://localhost/api/admin/lessons/l1/teaching-guide', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productionStatus: 'scripted',
          targetDurationMinutes: 12,
          gitBranch: '01-setup',
          hook: 'Hook ทดสอบ',
          scriptSteps: [{ id: 's1', title: 'ขั้นที่ 1', talkingPoints: 'พูดเรื่อง A' }],
          preRecordChecklist: ['เช็กไมค์'],
          recordingMarkers: [],
        }),
      }),
      { params: Promise.resolve({ lessonId: 'l1' }) },
    );

    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.guide.productionStatus).toBe('scripted');
    expect(data.guide.gitBranch).toBe('01-setup');
    expect(logAuditMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'admin-1',
        entityType: 'lesson_teaching_guide',
        entityId: 'l1',
      }),
    );
  });
});
