import 'server-only';

import { cache } from 'react';
import { redirect } from 'next/navigation';

import { getRequestSession } from '@/lib/auth/request-session';
import { createAuthReturnHref } from '@/lib/auth/safe-auth-return';

export type MemberAccess = Readonly<{
  id: string;
  name: string | null;
}>;

export const requireMember = cache(async (returnPath: string): Promise<MemberAccess> => {
  const session = await getRequestSession();
  const memberId = session?.user?.id;

  if (!memberId) {
    redirect(createAuthReturnHref('/login', returnPath));
  }

  return {
    id: memberId,
    name: session.user.name?.trim() || null,
  };
});
