import { cn } from '@/lib/utils';

interface CourseArtworkProps {
  title: string;
  slug: string;
  tags?: Array<{ name: string }>;
  // For narrow spots such as Bundle course rows: no tags, smaller title.
  compact?: boolean;
  // For a small cover beside the course's own title, as in the dashboard rows: no text at all.
  bare?: boolean;
  // Leaves bottom-left room for the course preview pill on covers without an uploaded image.
  reserveBottomCorner?: boolean;
}

const ARTWORK_THEMES = {
  ai: {
    glow: 'bg-violet-400/22',
    accent: 'bg-violet-400',
    pill: 'border-violet-300/25 bg-violet-400/15 text-violet-100',
  },
  react: {
    glow: 'bg-sky-400/22',
    accent: 'bg-sky-400',
    pill: 'border-sky-300/25 bg-sky-400/15 text-sky-100',
  },
  js: {
    glow: 'bg-amber-400/20',
    accent: 'bg-amber-400',
    pill: 'border-amber-300/25 bg-amber-400/15 text-amber-100',
  },
  git: {
    glow: 'bg-emerald-400/20',
    accent: 'bg-emerald-400',
    pill: 'border-emerald-300/25 bg-emerald-400/15 text-emerald-100',
  },
  web: {
    glow: 'bg-rose-400/20',
    accent: 'bg-rose-400',
    pill: 'border-rose-300/25 bg-rose-400/15 text-rose-100',
  },
  core: {
    glow: 'bg-cyan-400/22',
    accent: 'bg-cyan-400',
    pill: 'border-cyan-300/25 bg-cyan-400/15 text-cyan-100',
  },
} as const;

type ThemeKey = keyof typeof ARTWORK_THEMES;
const THEME_KEYS: readonly ThemeKey[] = ['ai', 'react', 'js', 'git', 'web', 'core'];

const TOPIC_THEME_RULES: ReadonlyArray<{ key: ThemeKey; pattern: RegExp }> = [
  { key: 'ai', pattern: /\b(?:ai|llm|gpt|claude|prompt|agent|copilot|vibe)\b/i },
  { key: 'react', pattern: /\b(?:react|next\.?js|nextjs|frontend|tailwind|ui)\b/i },
  { key: 'git', pattern: /\b(?:git|github|devops|docker|deploy|linux|cli)\b/i },
  { key: 'js', pattern: /\b(?:javascript|typescript|node\.?js|nodejs|express|backend|api)\b/i },
  { key: 'web', pattern: /\b(?:html|css|sass|design|responsive|web)\b/i },
];

function hashCourseSlug(slug: string): number {
  return Array.from(slug).reduce((hash, character) => {
    return Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  }, 2166136261);
}

function selectArtworkTheme(slug: string, title: string, tags?: Array<{ name: string }>) {
  const haystack = [slug.replaceAll('-', ' '), title, ...(tags?.map((tag) => tag.name) ?? [])].join(' ');
  const matched = TOPIC_THEME_RULES.find((rule) => rule.pattern.test(haystack));
  if (matched) return ARTWORK_THEMES[matched.key];
  const fallbackKey = THEME_KEYS[hashCourseSlug(slug) % THEME_KEYS.length];
  return ARTWORK_THEMES[fallbackKey];
}

export default function CourseArtwork({
  title,
  slug,
  tags,
  compact = false,
  bare = false,
  reserveBottomCorner = false,
}: CourseArtworkProps) {
  const theme = selectArtworkTheme(slug, title, tags);
  const artworkNumber = String((hashCourseSlug(slug) % 24) + 1).padStart(2, '0');
  const reserveCorner = reserveBottomCorner && !compact && !bare;

  return (
    // Fills its parent, which sets the size: a long title is clamped instead of stretching the cover.
    <div
      className={cn(
        'relative flex size-full flex-col overflow-hidden bg-navy bg-gradient-to-br from-navy via-navy to-navy-raised text-navy-foreground',
        bare
          ? 'justify-end p-3'
          : compact
            ? 'justify-end p-4'
            : reserveCorner
              ? 'justify-between px-5 pt-4 pb-16 sm:px-6 sm:pt-5 sm:pb-16'
              : 'justify-between p-5 sm:p-6',
      )}
      aria-hidden="true"
    >
      <div className="pointer-events-none absolute inset-0 opacity-[0.14] [background-image:radial-gradient(rgba(255,255,255,0.45)_1px,transparent_1px)] [background-size:20px_20px] [mask-image:linear-gradient(to_bottom_right,black,transparent_78%)]" />
      <div className={cn('pointer-events-none absolute -top-14 -right-12 size-52 rounded-full blur-3xl', theme.glow)} />

      {/* Subtle studio code-window silhouette anchored to the right edge so the top-left badge slot stays clear. */}
      {compact || bare ? null : (
        <div className="pointer-events-none absolute top-11 right-5 hidden w-28 flex-col gap-1.5 rounded-xl border border-navy-border bg-white/[0.04] p-2.5 backdrop-blur-sm sm:flex">
          <span className={cn('h-1 w-10 rounded-full opacity-75', theme.accent)} />
          <span className="h-1 w-16 rounded-full bg-white/20" />
          <span className="h-1 w-12 rounded-full bg-white/15" />
          <span className="h-1 w-14 rounded-full bg-white/10" />
        </div>
      )}

      {/* The top-left corner stays empty: course cards and Bundle rows put their own badges there. */}
      {compact || bare ? null : (
        <div className="relative flex items-center justify-end gap-2 text-caption font-medium">
          <span className="flex items-center gap-1" aria-hidden="true">
            <span className="size-1.5 rounded-full bg-white/25" />
            <span className="size-1.5 rounded-full bg-white/20" />
            <span className="size-1.5 rounded-full bg-white/15" />
          </span>
          <span className="font-mono tracking-[0.16em] text-navy-muted-foreground">MD—{artworkNumber}</span>
        </div>
      )}

      {bare ? (
        <div className="relative flex size-full flex-col justify-between">
          <div className="flex items-center justify-between gap-1.5">
            <span className="flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-white/35" />
              <span className="size-1.5 rounded-full bg-white/25" />
              <span className="size-1.5 rounded-full bg-white/15" />
            </span>
            <span className={cn('h-1.5 w-4 rounded-full opacity-90', theme.accent)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="h-1 w-3/4 rounded-full bg-white/25" />
            <span className="h-1 w-1/2 rounded-full bg-white/15" />
            <span className={cn('mt-0.5 block h-1 w-8 rounded-full', theme.accent)} />
          </div>
        </div>
      ) : (
        <div className="relative min-w-0">
          {compact ? null : (
            <div className={cn('flex flex-wrap gap-1.5', reserveCorner ? 'mb-2' : 'mb-2.5 sm:mb-3')}>
              {(tags?.length ? tags.slice(0, 2) : [{ name: 'คอร์สออนไลน์ภาษาไทย' }]).map((tag) => (
                <span key={tag.name} className={cn('rounded-full border px-2.5 py-0.5 text-caption font-medium backdrop-blur-sm', theme.pill)}>
                  {tag.name}
                </span>
              ))}
            </div>
          )}
          <strong className={cn('line-clamp-2 max-w-[17rem] leading-snug font-semibold text-navy-foreground text-balance', compact ? 'text-sm' : reserveCorner ? 'text-base sm:text-lg' : 'text-lg sm:text-xl')}>{title}</strong>
          <span className={cn('block h-0.5 w-10 rounded-full opacity-90', compact || reserveCorner ? 'mt-2.5' : 'mt-3.5', theme.accent)} />
        </div>
      )}
    </div>
  );
}
