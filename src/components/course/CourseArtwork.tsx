import { cn } from '@/lib/utils';

interface CourseArtworkProps {
  title: string;
  slug: string;
  tags?: Array<{ name: string }>;
  // For narrow spots such as Bundle course rows: no tags, smaller title.
  compact?: boolean;
  // For a small cover beside the course's own title, as in the dashboard rows: no text at all.
  bare?: boolean;
}

const ARTWORK_THEMES = {
  ai: {
    surface: 'bg-gradient-to-br from-slate-950 via-indigo-950 to-violet-900',
    glow: 'bg-violet-400/25',
    accent: 'bg-violet-300',
    pill: 'border-violet-200/20 bg-violet-400/15 text-violet-100',
  },
  react: {
    surface: 'bg-gradient-to-br from-slate-950 via-sky-950 to-cyan-900',
    glow: 'bg-sky-400/25',
    accent: 'bg-sky-300',
    pill: 'border-sky-200/20 bg-sky-400/15 text-sky-100',
  },
  js: {
    surface: 'bg-gradient-to-br from-slate-950 via-stone-900 to-amber-950',
    glow: 'bg-amber-400/25',
    accent: 'bg-amber-300',
    pill: 'border-amber-200/20 bg-amber-400/15 text-amber-100',
  },
  git: {
    surface: 'bg-gradient-to-br from-slate-950 via-emerald-950 to-teal-900',
    glow: 'bg-emerald-400/25',
    accent: 'bg-emerald-300',
    pill: 'border-emerald-200/20 bg-emerald-400/15 text-emerald-100',
  },
  web: {
    surface: 'bg-gradient-to-br from-slate-950 via-slate-900 to-rose-950',
    glow: 'bg-rose-400/25',
    accent: 'bg-rose-300',
    pill: 'border-rose-200/20 bg-rose-400/15 text-rose-100',
  },
  core: {
    surface: 'bg-gradient-to-br from-slate-950 via-blue-950 to-sky-900',
    glow: 'bg-cyan-400/25',
    accent: 'bg-cyan-300',
    pill: 'border-cyan-200/20 bg-cyan-400/15 text-cyan-100',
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

export default function CourseArtwork({ title, slug, tags, compact = false, bare = false }: CourseArtworkProps) {
  const theme = selectArtworkTheme(slug, title, tags);
  const artworkNumber = String((hashCourseSlug(slug) % 24) + 1).padStart(2, '0');

  return (
    // Fills its parent, which sets the size: a long title is clamped instead of stretching the cover.
    <div className={cn('relative flex size-full flex-col overflow-hidden text-white', bare ? 'justify-end p-3' : compact ? 'justify-end p-4' : 'justify-between p-5 sm:p-6', theme.surface)} aria-hidden="true">
      <div className="pointer-events-none absolute inset-0 opacity-[0.16] [background-image:radial-gradient(rgba(255,255,255,0.45)_1px,transparent_1px)] [background-size:20px_20px] [mask-image:linear-gradient(to_bottom_right,black,transparent_78%)]" />
      <div className={cn('pointer-events-none absolute -top-12 -right-10 size-44 rounded-full blur-3xl', theme.glow)} />

      {/* Subtle studio code-window silhouette anchored to the right edge so the top-left badge slot stays clear. */}
      {compact || bare ? null : (
        <div className="pointer-events-none absolute top-11 right-5 hidden w-28 flex-col gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] p-2.5 backdrop-blur-sm sm:flex">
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
          <span className="font-mono tracking-[0.16em] text-white/60">MD—{artworkNumber}</span>
        </div>
      )}

      {bare ? (
        <span className={cn('relative block h-1 w-8 rounded-full', theme.accent)} />
      ) : (
        <div className="relative min-w-0">
          {compact ? null : (
            <div className="mb-2.5 flex flex-wrap gap-1.5 sm:mb-3">
              {(tags?.length ? tags.slice(0, 2) : [{ name: 'คอร์สออนไลน์ภาษาไทย' }]).map((tag) => (
                <span key={tag.name} className={cn('rounded-full border px-2.5 py-0.5 text-caption font-medium backdrop-blur-sm', theme.pill)}>
                  {tag.name}
                </span>
              ))}
            </div>
          )}
          <strong className={cn('line-clamp-2 max-w-[17rem] leading-snug font-semibold text-white/95 text-balance', compact ? 'text-sm' : 'text-lg sm:text-xl')}>{title}</strong>
          <span className={cn('block h-0.5 w-10 rounded-full opacity-90', compact ? 'mt-2.5' : 'mt-3.5', theme.accent)} />
        </div>
      )}
    </div>
  );
}
