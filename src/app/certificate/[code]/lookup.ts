import { cache } from 'react';
import { headers } from 'next/headers';
import {
  getPublicCertificateVerification,
  normalizeCertificateLookupCode,
  type PublicCertificateVerification,
} from '@/lib/certificates/credentials';
import {
  checkRateLimit,
  getClientThrottleKeyFromHeaders,
  rateLimits,
} from '@/lib/security/rate-limit';

export type CertificateCredential = Extract<PublicCertificateVerification, { kind: 'active' | 'revoked' }>['credential'];
export type CertificateLookupResult =
  | { kind: 'found'; credential: CertificateCredential }
  | { kind: 'not_found' }
  | { kind: 'rate_limited' };

export const getCertificate = cache(async (rawCode: string): Promise<CertificateLookupResult> => {
  const normalizedCode = normalizeCertificateLookupCode(rawCode);
  if (!normalizedCode) {
    return { kind: 'not_found' };
  }

  const throttleKey = getClientThrottleKeyFromHeaders(await headers());
  const rateLimit = checkRateLimit(`certificate:${throttleKey}`, rateLimits.api);
  if (!rateLimit.success) {
    return { kind: 'rate_limited' };
  }

  const result = await getPublicCertificateVerification(normalizedCode);
  return result.kind === 'not_found'
    ? { kind: 'not_found' }
    : { kind: 'found', credential: result.credential };
});
