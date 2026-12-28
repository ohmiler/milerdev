import 'server-only';

import { cache } from 'react';

import { auth } from '@/lib/auth';

/**
 * The signed-in session, read from the database once per page render however many parts of the
 * page ask for it. Only for rendering: route handlers and actions call `auth()`, which always
 * reads the current state.
 */
export const getRequestSession = cache(() => auth());
