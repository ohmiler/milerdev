import { revalidatePath, revalidateTag } from 'next/cache';
import { COURSE_CATALOG_CACHE_TAG } from '@/lib/courses/revalidate';

/** Tags appear as filters and badges on the course catalog and course pages. */
export function revalidateTagPages(): void {
  revalidatePath('/courses');
  revalidateTag(COURSE_CATALOG_CACHE_TAG, { expire: 0 });
  revalidatePath('/courses/[slug]', 'page');
}

/** The course catalog and course pages list published bundles next to courses. */
export function revalidateBundleCatalog(): void {
  revalidatePath('/courses');
  revalidateTag(COURSE_CATALOG_CACHE_TAG, { expire: 0 });
  revalidatePath('/courses/[slug]', 'page');
}
