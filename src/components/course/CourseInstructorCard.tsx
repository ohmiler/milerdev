import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, ArrowUpRight } from 'lucide-react';

import CourseCoverImage from '@/components/course/CourseCoverImage';
import { FOUNDER, FOUNDER_STAGE_PHOTO } from '@/lib/content/founder';
import { resolveCoverImage } from '@/lib/courses/cover-image';
import type { InstructorProfileLink } from '@/lib/db/schema';
import { cn } from '@/lib/utils';

export interface CourseInstructor {
  name: string;
  avatarUrl: string | null;
  headline: string | null;
  bio: string | null;
  profileLinks: InstructorProfileLink[] | null;
}

// Links come from admin input; render only https, as the admin form requires.
const safeLinks = (links: InstructorProfileLink[] | null) => (links ?? []).filter((link) => {
  try {
    return new URL(link.url).protocol === 'https:';
  } catch {
    return false;
  }
});

const linkClass = 'inline-flex items-center gap-1.5 rounded-sm font-heading font-semibold text-link underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

/** The photo beside the profile, then who they are, what they wrote, and where to find them (ADR 0022). */
function InstructorLayout({ photo, role, name, bio, stats, links }: {
  /** Without a photo the profile stands alone, with the name's first letter beside it. */
  photo: ReactNode | null;
  role: string;
  name: string;
  bio: string | null;
  stats?: ReadonlyArray<{ label: string; value: string }>;
  links: ReactNode;
}) {
  const compactProfile = !photo && !bio && !stats?.length;

  return (
    <div
      className={cn(
        'grid gap-8',
        photo && 'md:grid-cols-[16rem_minmax(0,1fr)] md:items-start md:gap-10',
        compactProfile && 'max-w-xl rounded-2xl border border-border/80 bg-muted p-5 sm:p-6',
      )}
    >
      {photo ? <div className="relative aspect-[4/3] overflow-hidden rounded-3xl bg-muted shadow-[var(--academy-shadow-card)] ring-1 ring-border/70 md:aspect-[4/5]">{photo}</div> : null}
      <div className="grid gap-4">
        <div className="flex items-center gap-4">
          {photo ? null : (
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-secondary font-heading text-xl font-semibold text-secondary-foreground ring-1 ring-border/60" aria-hidden="true">{name.charAt(0)}</span>
          )}
          <div className="grid gap-1">
            <p className="text-sm font-semibold text-link">{role}</p>
            <h3 className="text-h3 font-semibold wrap-anywhere">{name}</h3>
          </div>
        </div>
        {bio ? <p className="max-w-2xl leading-8 whitespace-pre-line text-muted-foreground">{bio}</p> : null}
        {stats?.length ? (
          <ul className="grid max-w-md grid-cols-2 gap-3">
            {stats.map((stat) => (
              <li key={stat.label} className="rounded-2xl border border-border/60 bg-muted px-4 py-3.5">
                <strong className="block font-heading text-2xl font-bold tabular-nums">{stat.value}</strong>
                <span className="text-sm text-muted-foreground">{stat.label}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {links}
      </div>
    </div>
  );
}

/** The course's real instructor, with the profile an admin wrote on their user page. */
export default function CourseInstructorCard({ instructor }: { instructor: CourseInstructor }) {
  const links = safeLinks(instructor.profileLinks);
  const avatar = resolveCoverImage(instructor.avatarUrl);

  return (
    <InstructorLayout
      photo={avatar ? (
        // The name sits beside the photo, so the photo itself is decorative.
        <CourseCoverImage
          cover={avatar}
          fallback={(
            <span className="grid size-full place-items-center bg-secondary font-heading text-6xl font-semibold text-secondary-foreground" aria-hidden="true">{instructor.name.charAt(0)}</span>
          )}
          alt=""
          fill
          sizes="(min-width: 768px) 16rem, 100vw"
          className="object-cover"
        />
      ) : null}
      role={instructor.headline ?? 'ผู้สอนและดูแลเนื้อหาคอร์สนี้'}
      name={instructor.name}
      bio={instructor.bio}
      links={links.length > 0 ? (
        <p className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {links.map((link) => (
            <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
              {link.label}
            </a>
          ))}
        </p>
      ) : null}
    />
  );
}

/**
 * The founder, who teaches every MilerDev course today, for a course with no instructor assigned in admin
 * (ADR 0022). The same words and photo as Home and the About page.
 */
export function FounderInstructorCard() {
  return (
    <InstructorLayout
      photo={<Image src={FOUNDER_STAGE_PHOTO.src} alt={FOUNDER_STAGE_PHOTO.alt} fill sizes="(min-width: 768px) 16rem, 100vw" className="object-cover object-[40%_40%]" />}
      role={FOUNDER.role}
      name={`${FOUNDER.name} (จารย์โอม)`}
      bio={FOUNDER.bio}
      stats={FOUNDER.channelStats}
      links={(
        <p className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <a href={FOUNDER.youtube} target="_blank" rel="noopener noreferrer" className={linkClass}>
            ช่อง YouTube<ArrowUpRight className="size-4" aria-hidden="true" />
          </a>
          <Link href="/about" className={linkClass}>
            รู้จัก MilerDev<ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </p>
      )}
    />
  );
}
