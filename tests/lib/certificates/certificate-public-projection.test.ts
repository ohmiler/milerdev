import { describe, expect, it, vi } from 'vitest';

import {
  getPublicCertificateVerification,
  type CertificateProjectionStore,
} from '@/lib/certificates/credentials';

function storeFor(
  fact: Awaited<ReturnType<CertificateProjectionStore['readPublic']>>,
): CertificateProjectionStore {
  return {
    readOwner: vi.fn(),
    readPublic: vi.fn().mockResolvedValue(fact),
  };
}

const publicFact = {
  courseId: 'internal-course-id',
  certificateCode: 'CERT-ABCD-2345',
  recipientName: 'Miler Dev',
  courseTitle: 'TypeScript Foundations',
  courseSlug: 'typescript-foundations',
  completedAt: new Date('2026-07-20T00:00:00.000Z'),
  issuedAt: new Date('2026-07-21T00:00:00.000Z'),
  revokedAt: null,
};

describe('getPublicCertificateVerification', () => {
  it('returns minimal active, revoked, and not-found verification results', async () => {
    const active = await getPublicCertificateVerification(
      'CERT-ABCD-2345',
      storeFor(publicFact),
    );
    const revoked = await getPublicCertificateVerification(
      'CERT-ABCD-2345',
      storeFor({
        ...publicFact,
        revokedAt: new Date('2026-08-01T00:00:00.000Z'),
      }),
    );
    const notFound = await getPublicCertificateVerification(
      'CERT-MISSING',
      storeFor(null),
    );

    expect(active).toEqual({
      kind: 'active',
      credential: {
        code: 'CERT-ABCD-2345',
        recipientName: 'Miler Dev',
        courseTitle: 'TypeScript Foundations',
        courseSlug: 'typescript-foundations',
        completedAt: '2026-07-20T00:00:00.000Z',
        issuedAt: '2026-07-21T00:00:00.000Z',
        revokedAt: null,
      },
    });
    expect(revoked).toMatchObject({
      kind: 'revoked',
      credential: { revokedAt: '2026-08-01T00:00:00.000Z' },
    });
    expect(notFound).toEqual({ kind: 'not_found' });

    const serialized = JSON.stringify([active, revoked]);
    expect(serialized).not.toContain('internal-course-id');
    expect(serialized).not.toContain('userId');
    expect(serialized).not.toContain('revokedReason');
  });

  it.each([
    '',
    '   ',
    'NOHYPHEN',
    '../etc/passwd',
    'CERT_ABCD_2345',
    "' OR 1=1--",
    'CERT-A-B',
    'CERT-AAAA-BBBB-CCCC-DDDD-EEEE',
    `CERT-${'A'.repeat(40)}`,
  ])('returns not_found for malformed code %j without querying the store', async (badCode) => {
    const store = storeFor(publicFact);

    const result = await getPublicCertificateVerification(badCode, store);

    expect(result).toEqual({ kind: 'not_found' });
    expect(store.readPublic).not.toHaveBeenCalled();
  });

  it('normalizes lowercase and padded codes before reading the store', async () => {
    const store = storeFor(publicFact);

    const result = await getPublicCertificateVerification('  cert-abcd-2345  ', store);

    expect(store.readPublic).toHaveBeenCalledWith('CERT-ABCD-2345');
    expect(result.kind).toBe('active');
  });
});
