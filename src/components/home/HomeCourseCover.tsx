import CourseArtwork from '@/components/course/CourseArtwork';
import CourseCoverImage from '@/components/course/CourseCoverImage';
import { resolveCoverImage } from '@/lib/courses/cover-image';

/**
 * A course's cover on Home: the one uploaded for it, as on every other page, else the generated artwork. It
 * fills its parent, which sets the size and clips it. Always decorative: the course's name stands next to it.
 */
export default function HomeCourseCover({
  title,
  slug,
  thumbnailUrl,
  tags,
  compact = false,
  sizes,
}: {
  title: string;
  slug: string;
  thumbnailUrl: string | null;
  tags?: Array<{ name: string }>;
  /** For small spots, where the generated artwork drops its tags. */
  compact?: boolean;
  sizes: string;
}) {
  return (
    <CourseCoverImage
      cover={resolveCoverImage(thumbnailUrl)}
      fallback={<CourseArtwork title={title} slug={slug} tags={tags} compact={compact} />}
      alt=""
      width={640}
      height={400}
      sizes={sizes}
      className="size-full object-cover"
    />
  );
}
