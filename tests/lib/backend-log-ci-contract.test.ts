import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

function source(path: string): string {
    return readFileSync(resolve(process.cwd(), path), 'utf8').replace(/\r\n/g, '\n');
}

describe('backend production logging contract', () => {
    it('does not log recipient or subject data from email delivery', () => {
        const email = source('src/lib/notifications/email.ts');

        expect(email).not.toMatch(/console\.(?:log|warn|error)\([^\n]*(?:\bto\b|subject)/);
        expect(email).toContain("logEvent('email.resend.sent')");
        expect(email).toContain("{ action: 'email.send.failed' }");
    });

    it('does not log certificate, payment, event, or raw Bunny response identifiers', () => {
        const progress = source('src/app/api/progress/route.ts');
        const webhook = source('src/app/api/stripe/webhook/route.ts');
        const bunny = source('src/lib/bunny/storage.ts');
        const authConfig = source('src/lib/auth/index.ts');

        expect(progress).not.toMatch(/console\.log\([^\n]*(?:certificateCode|user\.id)/);
        expect(webhook).not.toMatch(/console\.(?:log|warn|error)\([^\n]*(?:event\.id|payment\.id|paymentId)/);
        expect(bunny).not.toContain('response.text()');
        expect(bunny).not.toContain('errorText');
        expect(authConfig).toContain("import \"server-only\"");
        expect(authConfig).toContain('logError(error');
        expect(authConfig).not.toMatch(/console\.error\([^\n]*(?:error\.message|error\.stack)/);
    });
});

function sourceFiles(dir: string): string[] {
    return readdirSync(resolve(process.cwd(), dir), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
        .map((entry) => `${entry.parentPath}/${entry.name}`.replace(/\\/g, '/'));
}

/**
 * Money, enrollment and reconciliation routes still to be converted (separate PR, kept apart
 * because these are high-risk areas). Remove entries as they are converted; do not add new ones.
 */
const ROUTES_STILL_TO_CONVERT: string[] = [];

const LIB_FILES_EXCLUDED_FROM_LOG_CONTRACT = [
    '/src/lib/error-handler.ts',
    '/src/lib/memory-diagnostics.ts',
    '/src/lib/db/migrate.ts',
];

/**
 * Library modules whose logError labels are being converted in a separate high-risk PR
 * (PR #3A commerce hardening). Remove entries once converted; do not add new ones.
 */
const LIB_LABELS_STILL_TO_CONVERT = [
    '/src/lib/commerce/promptpay-slip-handler.ts',
];

describe('server error logging contract', () => {
    const routeFiles = [
        ...sourceFiles('src/app/api'),
        resolve(process.cwd(), 'src/app/sitemap.ts').replace(/\\/g, '/'),
    ].filter((file) => !ROUTES_STILL_TO_CONVERT.some((skip) => file.endsWith(skip)));

    const libFiles = sourceFiles('src/lib')
        .filter((file) => !LIB_FILES_EXCLUDED_FROM_LOG_CONTRACT.some((skip) => file.endsWith(skip)));

    const files = [...routeFiles, ...libFiles];
    const labelCheckedFiles = files
        .filter((file) => !LIB_LABELS_STILL_TO_CONVERT.some((skip) => file.endsWith(skip)));

    it('never passes a raw error object, message, or stack to console.error in routes or server libs', () => {
        const offenders = files.filter((file) =>
            /console\.error\([^)]*\b(?:error|err)(?:\.(?:message|stack))?\b/.test(readFileSync(file, 'utf8')),
        );

        expect(offenders).toEqual([]);
    });

    it('gives every logError a stable dot-style label of at most 100 characters', () => {
        const bad: string[] = [];
        for (const file of labelCheckedFiles) {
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
    it('runs required tests non-interactively and gates merges on every job', () => {
        const workflow = source('.github/workflows/ci.yml');

        expect(workflow).toMatch(/\n  test:\n[\s\S]*?run: npm run test -- --run/);
        expect(workflow).toMatch(/\n  required-e2e:\n[\s\S]*?run: npm run test:e2e:required/);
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