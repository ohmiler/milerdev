import { revalidatePath, revalidateTag } from 'next/cache';
import { COURSE_CATALOG_CACHE_TAG, revalidateOfferPages } from '@/lib/courses/revalidate';

/** Tags appear as filters and badges on Home, the course catalog, course pages, and the sale page. */
export function revalidateTagPages(): void {
  revalidatePath('/');
  revalidatePath('/courses');
  revalidateTag(COURSE_CATALOG_CACHE_TAG, { expire: 0 });
  revalidatePath('/courses/[slug]', 'page');
  revalidateOfferPages();
}

/** Home, the course catalog, course pages, and the sale page show published bundles; each has its own page. */
export function revalidateBundleCatalog(): void {
  revalidatePath('/');
  revalidatePath('/courses');
  revalidateTag(COURSE_CATALOG_CACHE_TAG, { expire: 0 });
  revalidatePath('/courses/[slug]', 'page');
  revalidateOfferPages();
}
