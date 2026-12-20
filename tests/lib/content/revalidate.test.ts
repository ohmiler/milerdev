import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: mocks.revalidatePath,
  revalidateTag: mocks.revalidateTag,
}));

import { revalidateBundleCatalog, revalidateTagPages } from '@/lib/content/revalidate';
import { COURSE_CATALOG_CACHE_TAG } from '@/lib/courses/revalidate';

describe('content revalidation helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('revalidates Home, catalog, course pages, and catalog tag when tags change', () => {
    revalidateTagPages();

    expect(mocks.revalidatePath).toHaveBeenCalledWith('/');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/courses');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/courses/[slug]', 'page');
    expect(mocks.revalidateTag).toHaveBeenCalledWith(COURSE_CATALOG_CACHE_TAG, { expire: 0 });
  });

  it('revalidates Home, catalog, course pages, and catalog tag when bundles change', () => {
    revalidateBundleCatalog();

    expect(mocks.revalidatePath).toHaveBeenCalledWith('/');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/courses');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/courses/[slug]', 'page');
    expect(mocks.revalidateTag).toHaveBeenCalledWith(COURSE_CATALOG_CACHE_TAG, { expire: 0 });
  });
});
