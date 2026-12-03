import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const readSource = (path: string) => readFileSync(resolve(root, path), 'utf8');

// Admin keeps its own operations theme under src/app/admin/admin-theme.css (ADR 0007).
const SKIPPED_DIRECTORIES = ['src/app/admin', 'src/components/admin'];

function tsxFiles(directory: string): string[] {
  return readdirSync(resolve(root, directory)).flatMap((name) => {
    const path = join(directory, name).replaceAll('\\', '/');
    if (SKIPPED_DIRECTORIES.includes(path)) return [];
    if (statSync(resolve(root, path)).isDirectory()) return tsxFiles(path);
    return path.endsWith('.tsx') ? [path] : [];
  });
}

const LEGACY_SURFACE_TOKEN = /var\(--academy-(?:canvas|navy)\)/g;
const AD_HOC_MUTED_OPACITY = /(?<![-\w:])bg-muted\/\d+\b/g;
const ONE_OFF_RADIUS = /\brounded-\[1\.75rem\]/g;

describe('MilerDev Design System v2 guardrails (ADR 0024)', () => {
  const nonAdminFiles = [...tsxFiles('src/app'), ...tsxFiles('src/components')];
  const nonPrimitiveFiles = nonAdminFiles.filter((path) => !path.startsWith('src/components/ui/'));

  it('loads Anuphan display typography alongside IBM Plex Sans Thai and JetBrains Mono without redundant font preloads', () => {
    const layout = readSource('src/app/layout.tsx');
    const globals = readSource('src/app/globals.css');

    expect(layout).toContain('Anuphan');
    expect(layout).toContain('IBM_Plex_Sans_Thai');
    expect(layout).toContain('JetBrains_Mono');
    expect(layout).not.toContain('Prompt');
    expect(layout).not.toContain('Inter');
    expect(globals).toContain('--font-display: var(--font-anuphan), sans-serif;');
    expect(globals).toContain('--font-body: var(--font-plex-thai), sans-serif;');
  });

  it('locks the Crisp Precision radius scale and unified 80rem container rail in globals.css', () => {
    const globals = readSource('src/app/globals.css');

    expect(globals).toContain('--radius-md: 0.5rem;');
    expect(globals).toContain('--radius-lg: 0.625rem;');
    expect(globals).toContain('--radius-xl: 0.75rem;');
    expect(globals).toContain('--radius-2xl: 1rem;');
    expect(globals).toContain('max-width: 80rem;');
  });

  it('prohibits legacy --academy-canvas and --academy-navy references in non-admin TSX', () => {
    const offenders = nonAdminFiles
      .filter((path) => readSource(path).match(LEGACY_SURFACE_TOKEN))
      .map((path) => `${path}: ${[...new Set(readSource(path).match(LEGACY_SURFACE_TOKEN) ?? [])].join(', ')}`);

    expect(offenders).toEqual([]);
  });

  it('prohibits ad-hoc bg-muted/<opacity> surface drift outside UI primitives', () => {
    const offenders = nonPrimitiveFiles
      .filter((path) => readSource(path).match(AD_HOC_MUTED_OPACITY))
      .map((path) => `${path}: ${[...new Set(readSource(path).match(AD_HOC_MUTED_OPACITY) ?? [])].join(', ')}`);

    expect(offenders).toEqual([]);
  });

  it('prohibits stray one-off rounded-[1.75rem] declarations in non-admin TSX', () => {
    const offenders = nonAdminFiles.filter((path) => readSource(path).match(ONE_OFF_RADIUS));

    expect(offenders).toEqual([]);
  });

  it('keeps generated CourseArtwork covers on the unified Deep Obsidian Navy studio base', () => {
    const artwork = readSource('src/components/course/CourseArtwork.tsx');

    expect(artwork).toContain('bg-navy');
    expect(artwork).toContain('to-navy-raised');
    expect(artwork).not.toContain('from-slate-950');
  });

  it('flags sample violations cleanly so the guardrail patterns stay effective', () => {
    const sample = '<section className="bg-[var(--academy-canvas)] bg-muted/40 rounded-[1.75rem]" />';
    expect(sample.match(LEGACY_SURFACE_TOKEN)).toEqual(['var(--academy-canvas)']);
    expect(sample.match(AD_HOC_MUTED_OPACITY)).toEqual(['bg-muted/40']);
    expect(sample.match(ONE_OFF_RADIUS)).toEqual(['rounded-[1.75rem]']);
  });
});
