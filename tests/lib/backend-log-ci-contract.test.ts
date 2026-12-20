import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

function source(path: string): string {
    return readFileSync(resolve(process.cwd(), path), 'utf8').replace(/\r\n/g, '\n');
}

function stripJsComments(code: string): string {
    return code
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

/**
 * Extracts full balanced-parenthesis argument lists for matching `console.<method>(...)` calls,
 * including multiline calls and nested function calls.
 */
function extractConsoleCallArgs(code: string, methods: readonly ('log' | 'warn' | 'error')[]): string[] {
    const cleaned = stripJsComments(code);
    const pattern = new RegExp(`\\bconsole\\.(?:${methods.join('|')})\\s*\\(`, 'g');
    const results: string[] = [];

    for (const match of cleaned.matchAll(pattern)) {
        const start = (match.index ?? 0) + match[0].length;
        let depth = 1;
        let inQuote: "'" | '"' | '`' | null = null;
        let escaped = false;
        let end = cleaned.length;

        for (let i = start; i < cleaned.length; i += 1) {
            const ch = cleaned[i];
            if (inQuote) {
                if (escaped) {
                    escaped = false;
                } else if (ch === '\\') {
                    escaped = true;
                } else if (ch === inQuote) {
                    inQuote = null;
                }
                continue;
            }
            if (ch === "'" || ch === '"' || ch === '`') {
                inQuote = ch;
            } else if (ch === '(') {
                depth += 1;
            } else if (ch === ')') {
                depth -= 1;
                if (depth === 0) {
                    end = i;
                    break;
                }
            }
        }
        results.push(cleaned.slice(start, end));
    }
    return results;
}

describe('backend production logging contract', () => {
    it('does not log recipient or subject data from email delivery', () => {
        const email = source('src/lib/notifications/email.ts');
        const consoleArgs = extractConsoleCallArgs(email, ['log', 'warn', 'error']);

        expect(consoleArgs.some((args) => /\bto\b|subject/.test(args))).toBe(false);
        expect(email).toContain("logEvent('email.resend.sent')");
        expect(email).toContain("{ action: 'email.send.failed' }");
    });

    it('does not log certificate, payment, event, or raw Bunny response identifiers', () => {
        const progress = source('src/app/api/progress/route.ts');
        const webhook = source('src/app/api/stripe/webhook/route.ts');
        const bunny = source('src/lib/bunny/storage.ts');
        const authConfig = source('src/lib/auth/index.ts');

        expect(
            extractConsoleCallArgs(progress, ['log']).some((args) => /(?:certificateCode|user\.id)/.test(args)),
        ).toBe(false);
        expect(
            extractConsoleCallArgs(webhook, ['log', 'warn', 'error']).some((args) => /(?:event\.id|payment\.id|paymentId)/.test(args)),
        ).toBe(false);
        expect(bunny).not.toContain('response.text()');
        expect(bunny).not.toContain('errorText');
        expect(authConfig).toContain("import \"server-only\"");
        expect(authConfig).toContain('logError(error');
        expect(
            extractConsoleCallArgs(authConfig, ['error']).some((args) => /(?:error\.message|error\.stack)/.test(args)),
        ).toBe(false);
    });
});

function sourceFiles(dir: string): string[] {
    return readdirSync(resolve(process.cwd(), dir), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
        .map((entry) => `${entry.parentPath}/${entry.name}`.replace(/\\/g, '/'));
}

const LIB_FILES_EXCLUDED_FROM_LOG_CONTRACT = [
    '/src/lib/error-handler.ts',
    '/src/lib/memory-diagnostics.ts',
    '/src/lib/db/migrate.ts',
];

describe('server error logging contract', () => {
    const routeFiles = [
        ...sourceFiles('src/app/api'),
        resolve(process.cwd(), 'src/app/sitemap.ts').replace(/\\/g, '/'),
    ];

    const libFiles = sourceFiles('src/lib')
        .filter((file) => !LIB_FILES_EXCLUDED_FROM_LOG_CONTRACT.some((skip) => file.endsWith(skip)));

    const files = [...routeFiles, ...libFiles];

    it('never passes a raw error object, message, or stack to console.error in routes or server libs (including multiline calls)', () => {
        const offenders = files.filter((file) => {
            const callArgs = extractConsoleCallArgs(readFileSync(file, 'utf8'), ['error']);
            return callArgs.some((args) => /\b(?:error|err)(?:\.(?:message|stack))?\b/.test(args));
        });

        expect(offenders).toEqual([]);
    });

    it('gives every logError a stable dot-style label of at most 100 characters', () => {
        const bad: string[] = [];
        for (const file of files) {
            const text = readFileSync(file, 'utf8');
            for (const match of text.matchAll(/logError\([^;]*?\{\s*action:\s*(['"])([^'"]*)\1/g)) {
                const label = match[2];
                if (!/^[a-z0-9_]+(\.[a-z0-9_]+)+$/.test(label) || label.length > 100) {
                    bad.push(`${file}: ${label}`);
                }
            }
        }

        expect(bad).toEqual([]);
    });
});

describe('CI test gate contract', () => {
    it('runs required tests, real-DB integration tests, vinext build, workerd smoke, and gates merges on every job', () => {
        const workflow = source('.github/workflows/ci.yml');

        expect(workflow).toMatch(/\n  test:\n[\s\S]*?run: npm run test -- --run/);
        expect(workflow).toMatch(/\n  required-e2e:\n[\s\S]*?run: npx vitest run --config vitest\.mysql\.config\.ts/);
        expect(workflow).toMatch(/\n  required-e2e:\n[\s\S]*?run: npm run test:e2e:required/);
        expect(workflow).toMatch(/\n  build:\n[\s\S]*?run: npm run build:vinext/);
        expect(workflow).toMatch(/\n  build:\n[\s\S]*?run: npm run smoke:vinext/);
        expect(workflow).not.toContain('# test:');

        // The gate waits for every job and still runs when one failed, because GitHub reports a
        // skipped job as passed. It fails unless every result is success.
        const gate = workflow.slice(workflow.indexOf('\n  ci-passed:\n'));
        expect(gate).toContain('name: CI passed');
        expect(gate).toContain('if: ${{ !cancelled() }}');
        expect(gate).toContain('needs: [lint-and-typecheck, test, required-e2e, build]');
        expect(gate).toMatch(/if \[ "\$result" != "success" \]; then[\s\S]*?exit 1/);
    });
});