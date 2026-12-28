'use client';

import { useEffect, useState } from 'react';

import {
  isMissingPageFile,
  mayReloadForMissingFile,
  reloadWithFreshFiles,
  rememberReloadForMissingFile,
} from '@/lib/runtime/missing-page-file';

/**
 * For the error screens. When the error is a file that a deploy took away, the page loads itself again once and
 * `recovering` is true meanwhile. `retry` then also reloads: rendering again would ask for the same missing file.
 */
export function useMissingFileRecovery(error: unknown, retry: () => void): { recovering: boolean; retry: () => void } {
  const missingFile = isMissingPageFile(error);
  const [recovering] = useState(() => missingFile && mayReloadForMissingFile());

  useEffect(() => {
    if (!recovering) return;
    rememberReloadForMissingFile();
    void reloadWithFreshFiles(error);
  }, [error, recovering]);

  return { recovering, retry: missingFile ? () => void reloadWithFreshFiles(error) : retry };
}
