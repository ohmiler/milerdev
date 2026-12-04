import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const readSource = (path: string) => readFileSync(resolve(root, path), 'utf8');

// Admin keeps its own operations UI (ADR 0007).
const SKIPPED_DIRECTORIES = ['src/app/admin', 'src/components/admin'];
// Files allowed to go under 13px as a whole, each with its reason. None today.
const ALLOWED_FILES: string[] = [];
// Narrow, non-Thai micro-text tokens explicitly allowed in shared UI primitives.
const ALLOWED_MICRO_TOKENS: Record<string, { pattern: RegExp; reason: string }[]> = {
  'src/components/ui/avatar.tsx': [
    {
      pattern: /group-data-\[size=sm\]\/avatar:text-xs/g,
      reason: '24px (size-6) sm avatar fallback holds a single-character monogram, never Thai copy',
    },
  ],
};

function walkFiles(directory: string, extension: string): string[] {
  return readdirSync(resolve(root, directory)).flatMap((name) => {
    const path = join(directory, name).replaceAll('\\', '/');
    if (SKIPPED_DIRECTORIES.includes(path)) return [];
    if (statSync(resolve(root, path)).isDirectory()) return walkFiles(path, extension);
    return path.endsWith(extension) && !ALLOWED_FILES.includes(path) ? [path] : [];
  });
}

function stripAllowedMicroTokens(path: string, source: string): string {
  const allowed = ALLOWED_MICRO_TOKENS[path];
  if (!allowed) return source;
  return allowed.reduce((current, { pattern }) => current.replace(pattern, ''), source);
}

// Font sizes under 13px: Thai stacks vowels and tone marks, and below that they blur together.
function smallSizes(source: string): string[] {
  const found: string[] = [...(source.match(/(?<![\w-])text-xs(?![\w-])/g) ?? [])];
  for (const [match, value, unit] of source.matchAll(/(?<![\w-])text-\[(\d*\.?\d+)(rem|px)\]/g)) {
    const pixels = unit === 'rem' ? Number(value) * 16 : Number(value);
    if (pixels < 13) found.push(match);
  }
  return found;
}

// CSS Modules font-size / font shorthand floor: every size (including clamp() minimums) must stay >= 13px (0.8125rem).
function smallCssFontSizes(source: string): string[] {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const found: string[] = [];

  for (const [, declaration] of withoutComments.matchAll(/\bfont(?:-size)?\s*:\s*([^;{}]+);/gi)) {
    const clampMatch = declaration.match(/clamp\(\s*(\d*\.?\d+)(rem|px)\b/i);
    if (clampMatch) {
      const pixels = clampMatch[2].toLowerCase() === 'rem' ? Number(clampMatch[1]) * 16 : Number(clampMatch[1]);
      if (pixels < 13) found.push(`${clampMatch[1]}${clampMatch[2]} (clamp min)`);
      continue;
    }

    // Strip line-height after `/` in `font:` shorthand so `/12px` is not mistaken for font-size.
    const withoutLineHeight = declaration.replace(/\/\s*[^\s,;]+/g, '');
    for (const [match, value, unit] of withoutLineHeight.matchAll(/(?<![\w.-])(\d*\.?\d+)(rem|px)\b/gi)) {
      const pixels = unit.toLowerCase() === 'rem' ? Number(value) * 16 : Number(value);
      if (pixels < 13) found.push(match);
    }
  }

  return found;
}

describe('minimum readable text size', () => {
  it('keeps every non-admin page, component, and UI primitive at 13px or larger', () => {
    const files = [...walkFiles('src/app', '.tsx'), ...walkFiles('src/components', '.tsx')];
    expect(files.some((path) => path.startsWith('src/components/ui/'))).toBe(true);

    const offenders = files
      .map((path) => ({
        path: relative(root, resolve(root, path)).replaceAll('\\', '/'),
        sizes: smallSizes(stripAllowedMicroTokens(path, readSource(path))),
      }))
      .filter(({ sizes }) => sizes.length > 0)
      .map(({ path, sizes }) => `${path}: ${sizes.join(', ')}`);

    expect(offenders).toEqual([]);
  });

  it('drops micro-text exceptions once their primitive no longer uses them', () => {
    for (const [path, rules] of Object.entries(ALLOWED_MICRO_TOKENS)) {
      const source = readSource(path);
      for (const { pattern, reason } of rules) {
        expect(source.match(pattern)?.length ?? 0, `${path} no longer matches (${reason}); remove from ALLOWED_MICRO_TOKENS`).toBeGreaterThan(0);
      }
    }
  });

  it('keeps every non-admin CSS module font size at 13px (0.8125rem) or larger', () => {
    const cssModules = walkFiles('src', '.module.css');
    expect(cssModules).toContain('src/components/certificate/CertificateArtifact.module.css');

    const offenders = cssModules
      .map((path) => ({ path, sizes: smallCssFontSizes(readSource(path)) }))
      .filter(({ sizes }) => sizes.length > 0)
      .map(({ path, sizes }) => `${path}: ${sizes.join(', ')}`);

    expect(offenders).toEqual([]);
  });

  it('offers text-caption (13px) as the smallest step of the type scale', () => {
    const globals = readSource('src/app/globals.css');

    expect(globals).toContain('--type-caption: 0.8125rem;');
    expect(globals).toContain('--text-caption: var(--type-caption);');
  });

  it('sizes the shared badge and menu label for Thai', () => {
    const badge = readSource('src/components/ui/badge.tsx');
    // A 24px badge leaves room for Thai marks above and below a 13px line; 20px clipped them.
    expect(badge).toContain('h-6');
    expect(badge).toContain('text-caption');
    expect(smallSizes(badge)).toEqual([]);
    expect(readSource('src/components/ui/dropdown-menu.tsx')).toContain('"px-3 py-2.5 text-caption text-muted-foreground');
  });

  it('flags the sizes it is meant to catch in TSX and CSS modules', () => {
    expect(smallSizes('className="text-xs text-[11px] text-[0.75rem] text-[0.8125rem] text-[13px] text-xs-foo"')).toEqual([
      'text-xs',
      'text-[11px]',
      'text-[0.75rem]',
    ]);
    expect(smallCssFontSizes(`
      /* comment 10px */
      .a { font-size: 12px; }
      .b { font-size: 0.75rem; }
      .c { font-size: 0.8125rem; }
      .d { font-size: 13px; }
      .e { font: 700 0.72rem/1.4 var(--font-code); }
      .f { font: 700 0.8125rem/1.4 var(--font-code); }
      .g { font-size: clamp(0.75rem, 2vw, 1.2rem); }
      .h { font: 900 clamp(1.5rem, 6vw, 4rem)/1.4 var(--font-code); }
      .i { font: 400 14px/12px sans-serif; }
    `)).toEqual([
      '12px',
      '0.75rem',
      '0.72rem',
      '0.75rem (clamp min)',
    ]);
  });
});
