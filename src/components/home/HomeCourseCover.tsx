import Image from 'next/image';

import CourseArtwork from '@/components/course/CourseArtwork';
import CourseCoverImage from '@/components/course/CourseCoverImage';
import { resolveCoverImage } from '@/lib/courses/cover-image';
import { HOME_COURSE_SHOWCASE } from '@/lib/home/course-showcase';

/**
 * A course's cover on Home (ADR 0028): its drawn cover when it has one, else the cover uploaded for it, else
 * the generated artwork. It fills its parent, which sets the size and clips it. Always decorative: the
 * course's name stands next to it.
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
  const drawn = HOME_COURSE_SHOWCASE[slug]?.cover;

  if (drawn) {
    // An SVG needs no resizing. It is wider than any cover here, so only its plain sides are cut.
    return <Image src={drawn} alt="" fill unoptimized className="object-cover object-bottom" />;
  }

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
