import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const readSource = (path: string) => readFileSync(resolve(root, path), 'utf8');

const PILL_GEOMETRY_REGRESSION = /\brounded-4xl\b/g;
const ELECTRIC_CYAN_FOCUS = /\b(?:focus|hover|data-open):bg-accent\b|\bfocus:text-accent-foreground\b/g;
const FORBIDDEN_CLIENT_LESSON_IMPORT = /\b(?:from\s+['"]|import\(\s*['"]|require\(\s*['"])(?:sanitize-html|lowlight|@tiptap\/extension-code-block-lowlight)(?:\/[^'"]*)?['"]/g;
const SIDEBAR_HEADING_TAG = /<h[1-6]\b/i;

describe('UI primitives and architecture guardrails', () => {
  it('keeps AlertDialogContent, InputGroup, NativeSelect, SelectTrigger, and TabsList off rounded-4xl pill geometry', () => {
    const guardedPrimitives: { path: string; expectedRadii: string[] }[] = [
      { path: 'src/components/ui/alert-dialog.tsx', expectedRadii: ['rounded-2xl'] },
      { path: 'src/components/ui/input-group.tsx', expectedRadii: ['rounded-xl', 'rounded-lg'] },
      { path: 'src/components/ui/native-select.tsx', expectedRadii: ['rounded-xl', 'rounded-lg'] },
      { path: 'src/components/ui/select.tsx', expectedRadii: ['rounded-xl', 'rounded-lg'] },
      { path: 'src/components/ui/tabs.tsx', expectedRadii: ['rounded-xl'] },
    ];

    for (const { path, expectedRadii } of guardedPrimitives) {
      const source = readSource(path);
      expect(source.match(PILL_GEOMETRY_REGRESSION), `${path} regressed to rounded-4xl`).toBeNull();
      for (const radius of expectedRadii) {
        expect(source, `${path} missing expected ${radius}`).toContain(radius);
      }
    }

    const uiFiles = readdirSync(resolve(root, 'src/components/ui'))
      .filter((name) => name.endsWith('.tsx'))
      .map((name) => join('src/components/ui', name).replaceAll('\\', '/'));

    const offenders = uiFiles.filter((path) => readSource(path).match(PILL_GEOMETRY_REGRESSION) !== null);
    expect(offenders).toEqual([]);
  });

  it('keeps select and dropdown-menu highlights on semantic secondary fills instead of electric-cyan focus:bg-accent', () => {
    for (const path of ['src/components/ui/select.tsx', 'src/components/ui/dropdown-menu.tsx']) {
      const source = readSource(path);
      expect(source.match(ELECTRIC_CYAN_FOCUS), `${path} regressed to electric-cyan accent focus`).toBeNull();
      expect(source, `${path} should highlight focused items with focus:bg-secondary`).toContain('focus:bg-secondary');
      expect(source, `${path} should pair focus:bg-secondary with focus:text-secondary-foreground`).toContain('focus:text-secondary-foreground');
    }
  });

  it('keeps sanitize-html and lowlight out of the client LearnPageClient bundle', () => {
    const path = 'src/components/course/LearnPageClient.tsx';
    const source = readSource(path);

    expect(source.trimStart().startsWith("'use client';") || source.trimStart().startsWith('"use client";')).toBe(true);
    expect(source.match(FORBIDDEN_CLIENT_LESSON_IMPORT), `${path} must not import sanitize-html or lowlight on the client`).toBeNull();
  });

  it('keeps AdminSidebar group labels as non-heading text so no <h2> precedes <main> <h1>', () => {
    const path = 'src/components/admin/AdminSidebar.tsx';
    const source = readSource(path);

    expect(source).not.toMatch(SIDEBAR_HEADING_TAG);
    expect(source).toMatch(/<p\b[^>]*>\{group\.title\}<\/p>/);
  });

  it('catches sample regressions so every guardrail pattern stays effective', () => {
    expect('className="rounded-4xl p-6"'.match(PILL_GEOMETRY_REGRESSION)).toEqual(['rounded-4xl']);
    expect('focus:bg-accent focus:text-accent-foreground data-open:bg-accent'.match(ELECTRIC_CYAN_FOCUS)).toEqual([
      'focus:bg-accent',
      'focus:text-accent-foreground',
      'data-open:bg-accent',
    ]);
    expect(`
      import sanitizeHtml from 'sanitize-html';
      import { common } from 'lowlight';
      const mod = await import('lowlight/lib/core');
    `.match(FORBIDDEN_CLIENT_LESSON_IMPORT)?.length).toBe(3);
    expect('<h2 className="text-xs">{group.title}</h2>').toMatch(SIDEBAR_HEADING_TAG);
  });
});
