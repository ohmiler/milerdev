import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readSource = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('Home spacing foundation', () => {
  it('keeps the legacy universal reset from overriding Tailwind spacing utilities', () => {
    const globals = readSource('src/app/globals.css');
    const universalRules = globals.match(/(?:^|\n)\s*\*\s*\{[^}]+\}/g) ?? [];
    const sizingRule = universalRules.find((rule) => rule.includes('box-sizing')) ?? '';

    expect(sizingRule).toContain('box-sizing: border-box;');
    expect(sizingRule).not.toMatch(/margin\s*:/);
    expect(sizingRule).not.toMatch(/padding\s*:/);
  });

  it('limits the shared container to inline gutters', () => {
    const globals = readSource('src/app/globals.css');
    const containerRule = globals.match(/\/\* Container \*\/\s*\.container\s*\{[^}]+\}/)?.[0] ?? '';

    expect(containerRule).toContain('padding-inline: 1.5rem;');
    expect(containerRule).not.toMatch(/padding\s*:/);
  });

  // ADR 0021, 0031: hero, partners, courses, lesson-preview (only with a free lesson), studio-proof,
  // reviews (only with verified reviews), sponsor, faq, closing.
  it('marks the approved Home sections for rendered spacing checks', () => {
    const home = readSource('src/app/page.tsx');

    for (const section of ['courses', 'faq']) {
      expect(home).toContain(`data-home-section="${section}"`);
    }
    for (const [path, section] of [
      ['src/components/home/HomeHero.tsx', 'hero'],
      ['src/components/home/HomeClosing.tsx', 'closing'],
      ['src/components/home/HomePartners.tsx', 'partners'],
      ['src/components/home/HomeLessonPreview.tsx', 'lesson-preview'],
      ['src/components/home/StudioProofSection.tsx', 'studio-proof'],
      ['src/components/home/HomeReviews.tsx', 'reviews'],
      ['src/components/home/HomeSponsor.tsx', 'sponsor'],
    ]) {
      expect(readSource(path), path).toContain(`data-home-section="${section}"`);
    }
    expect(home).toContain('lessonPreview ? <HomeLessonPreview');
    expect(home).toContain('reviews.length > 0 ? <HomeReviews');
    expect(home).toContain('<HomeSponsor');
    expect(home).toContain('<HomeHero>');
    expect(home).toContain('<HomeClosing');
  });

  it('exposes the type scale as utilities instead of one-off sizes', () => {
    const globals = readSource('src/app/globals.css');
    const theme = globals.match(/@theme inline\s*\{[^}]+\}/)?.[0] ?? '';

    for (const step of ['hero', 'display', 'h1', 'section', 'h2', 'h3', 'lead', 'caption']) {
      expect(theme).toContain(`--text-${step}: var(--type-${step});`);
      expect(globals).toMatch(new RegExp(`--type-${step}: [^;]+;`));
    }
    // Thai stacks marks above and below the line: headings never get a line height under 1.22. The Latin-only
    // slogan has a token of its own.
    expect(globals).toContain('--leading-display: 1.22;');
    expect(readSource('src/components/layout/SectionHeader.tsx')).toContain('text-h2');
  });

  it('gives every Home section heading the shared SectionHeader instead of its own size', () => {
    for (const path of [
      'src/app/page.tsx',
      'src/components/home/HomeLessonPreview.tsx',
      'src/components/home/StudioProofSection.tsx',
      'src/components/home/HomeReviews.tsx',
      'src/components/home/HomeSponsor.tsx',
      'src/components/home/HomeClosing.tsx',
    ]) {
      const source = readSource(path);
      expect(source, path).toContain('<SectionHeader');
      expect(source, path).not.toMatch(/<h2\b/);
      expect(source, path).not.toMatch(/\btext-\[(?:clamp|\d)/);
    }
    expect(readSource('src/components/home/HomeHero.tsx')).toContain("'text-hero font-bold");
  });
});
