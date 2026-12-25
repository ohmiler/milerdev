import { cache } from 'react';

import { getPublishedBundleDetail } from '@/lib/bundles/bundle-detail';

/** One read per request, shared by the layout's 404 check, the metadata and the page. */
export const readBundleDetail = cache((slug: string) => getPublishedBundleDetail(slug));
