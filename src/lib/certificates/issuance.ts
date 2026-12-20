import 'server-only';

import { createId } from '@paralleldrive/cuid2';
import { and, asc, eq } from 'drizzle-orm';

import { generateCertificateCode } from '@/lib/certificates/code';
import { db } from '@/lib/db';
import { activeCertificateColumns, type ActiveCertificate } from '@/lib/db/projections';
import { certificates, courses, enrollments, users } from '@/lib/db/schema';
import { isDuplicateKeyError } from '@/lib/db/safe-insert';
import { sendCertificateEmail } from '@/lib/notifications/email';
import { runInBackground } from '@/lib/runtime/background';
import { logError } from '@/lib/error-handler';

export class CertificateNotFoundError extends Error {
  readonly entity: 'user' | 'course';

  constructor(entity: 'user' | 'course', message: string) {
    super(message);
    this.name = 'CertificateNotFoundError';
    this.entity = entity;
  }
}

type CertificateRecord = ActiveCertificate;
type IssuanceAuthority = 'explicit_admin_intent' | 'verified_completion';

type IssuanceOutcome =
  | { kind: 'not_completed' }
  | {
    kind: 'ready' | 'revoked';
    certificate: CertificateRecord;
    isNew: false;
  }
  | {
    kind: 'issued';
    certificate: CertificateRecord;
    isNew: true;
    delivery: {
      email: string | null;
      name: string | null;
      courseTitle: string;
    };
  };

export type CompletedCertificateResult =
  | { kind: 'ready' | 'issued' | 'revoked'; code: string }
  | { kind: 'not_completed' };

const MAX_CODE_ATTEMPTS = 5;

async function issueCertificateWithAuthority(
  userId: string,
  courseId: string,
  authority: IssuanceAuthority,
): Promise<IssuanceOutcome> {
  const outcome = await (async (): Promise<IssuanceOutcome> => {
    const [user] = await db
      .select({ name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!user) throw new CertificateNotFoundError('user', 'Certificate subject not found');

    const [existing] = await db
      .select(activeCertificateColumns)
      .from(certificates)
      .where(and(
        eq(certificates.userId, userId),
        eq(certificates.courseId, courseId),
      ))
      .orderBy(asc(certificates.revokedAt))
      .limit(1);
    if (existing) {
      return {
        kind: existing.revokedAt ? 'revoked' : 'ready',
        certificate: existing,
        isNew: false,
      };
    }

    let completedAt = new Date();
    if (authority === 'verified_completion') {
      const [enrollment] = await db
        .select({ completedAt: enrollments.completedAt })
        .from(enrollments)
        .where(and(
          eq(enrollments.userId, userId),
          eq(enrollments.courseId, courseId),
        ))
        .limit(1);
      if (!enrollment?.completedAt) return { kind: 'not_completed' };
      completedAt = enrollment.completedAt;
    }

    const [course] = await db
      .select({
        title: courses.title,
      })
      .from(courses)
      .where(eq(courses.id, courseId))
      .limit(1);
    if (!course) throw new CertificateNotFoundError('course', 'Certificate course not found');

    const id = createId();
    const issuedAt = new Date();
    let certificateCode = '';
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
      certificateCode = generateCertificateCode();
      try {
        await db.insert(certificates).values({
          id,
          userId,
          courseId,
          certificateCode,
          recipientName: user.name || 'ผู้เรียน',
          courseTitle: course.title,
          completedAt,
          issuedAt,
        });
        break;
      } catch (error) {
        if (!isDuplicateKeyError(error)) {
          throw error;
        }
        const [raced] = await db
          .select(activeCertificateColumns)
          .from(certificates)
          .where(and(
            eq(certificates.userId, userId),
            eq(certificates.courseId, courseId),
          ))
          .orderBy(asc(certificates.revokedAt))
          .limit(1);
        if (raced) {
          return {
            kind: raced.revokedAt ? 'revoked' : 'ready',
            certificate: raced,
            isNew: false,
          };
        }
        if (attempt === MAX_CODE_ATTEMPTS - 1) {
          throw error;
        }
      }
    }

    const [certificate] = await db
      .select(activeCertificateColumns)
      .from(certificates)
      .where(eq(certificates.id, id))
      .limit(1);
    if (!certificate) throw new Error('Certificate insert was not readable');

    return {
      kind: 'issued',
      certificate,
      isNew: true,
      delivery: {
        email: user.email,
        name: user.name,
        courseTitle: course.title,
      },
    };
  })();

  if (outcome.kind === 'issued') {
    const { certificate, delivery } = outcome;
    if (delivery.email) {
      runInBackground(sendCertificateEmail({
        email: delivery.email,
        name: delivery.name || 'ผู้เรียน',
        courseName: delivery.courseTitle,
        certificateCode: certificate.certificateCode,
      }).catch((error) => logError(
        error instanceof Error ? error : new Error(String(error)),
        { action: 'certificate.email.failed' },
      )));
    }
  }

  return outcome;
}

export async function issueCertificate(userId: string, courseId: string): Promise<{
  certificate: CertificateRecord;
  isNew: boolean;
}> {
  const outcome = await issueCertificateWithAuthority(userId, courseId, 'explicit_admin_intent');
  if (outcome.kind === 'not_completed') {
    throw new Error('Unexpected completion requirement for admin certificate issuance');
  }
  return { certificate: outcome.certificate, isNew: outcome.isNew };
}

export async function ensureCompletedCertificate(
  userId: string,
  courseId: string,
): Promise<CompletedCertificateResult> {
  const outcome = await issueCertificateWithAuthority(userId, courseId, 'verified_completion');
  if (outcome.kind === 'not_completed') return outcome;
  return {
    kind: outcome.kind,
    code: outcome.certificate.certificateCode,
  };
}
