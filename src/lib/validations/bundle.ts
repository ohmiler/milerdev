import { z } from 'zod';
import { imageUrlSchema } from '@/lib/validations/admin';

const MAX_BUNDLE_PRICE = 99_999_999.99;

const bundlePriceSchema = z.union([z.string(), z.number()])
  .transform((value) => Number(value))
  .refine((value) => Number.isFinite(value) && value >= 0 && value <= MAX_BUNDLE_PRICE, 'Invalid price')
  .transform((value) => value.toFixed(2));

export function sanitizeBundleSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9ก-๙\s-]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .substring(0, 100);
}

export const adminBundleMutationSchema = z.object({
  title: z.string().trim().min(1).max(255),
  slug: z.string().trim().max(255).optional(),
  description: z.string().max(100_000).nullish(),
  thumbnailUrl: imageUrlSchema('รูปภาพปก Bundle').nullish(),
  price: bundlePriceSchema,
  status: z.enum(['draft', 'published', 'archived']),
  courseIds: z.array(z.string().min(1).max(36)).min(2),
}).strict().superRefine((value, context) => {
  if (new Set(value.courseIds).size !== value.courseIds.length) {
    context.addIssue({
      code: 'custom',
      path: ['courseIds'],
      message: 'Duplicate course IDs are not allowed',
    });
  }
});
