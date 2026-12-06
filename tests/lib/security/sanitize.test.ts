import { describe, expect, it } from 'vitest';
import {
    getProcessedDocContent,
    highlightCodeBlocks,
    sanitizeRichContent,
} from '@/lib/security/sanitize';
import { prepareLessonContent } from '@/lib/learning/lesson-content';

describe('rich content processing', () => {
    const quote = String.fromCharCode(34);

    it('highlights registered language aliases', () => {
        const result = highlightCodeBlocks(
            '<pre><code class=' + quote + 'language-ts' + quote +
            '>const answer: number = 42;</code></pre>'
        );

        expect(result).toContain('<pre data-language=' + quote + 'ts' + quote + '><code>');
        expect(result).toContain('hljs-keyword');
        expect(result).toContain('hljs-number');
    });

    it('preserves the unknown-language fallback without throwing', () => {
        const result = highlightCodeBlocks(
            '<pre><code class=' + quote + 'language-unknown-course-lang' + quote +
            '>const answer = 42;</code></pre>'
        );

        expect(result).toContain(
            '<pre data-language=' + quote + 'unknown-course-lang' + quote + '><code>'
        );
        expect(result).toContain('answer');
    });

    it('continues to remove unsafe rich-content markup and URLs', () => {
        const result = sanitizeRichContent(
            '<p>safe</p><script>alert(1)</script><a href=' + quote +
            'javascript:alert(1)' + quote + '>link</a>'
        );

        expect(result).toContain('<p>safe</p>');
        expect(result).toContain('<a>link</a>');
        expect(result).not.toContain('<script');
        expect(result).not.toContain('javascript:');
    });

    it('strips SVG, MathML, iframe, style, and inline event handlers (onerror/onload)', () => {
        const payload = [
            '<p>keep</p>',
            '<svg onload="alert(1)"><script>alert(2)</script></svg>',
            '<math><mi xlink:href="javascript:alert(3)">x</mi></math>',
            '<img src="https://cdn.example.com/a.png" onerror="alert(4)" onload="alert(5)" alt="ok" />',
            '<iframe src="https://evil.example/embed"></iframe>',
            '<style>body { display: none; }</style>',
        ].join('');

        const rich = sanitizeRichContent(payload);
        const lesson = prepareLessonContent(payload) ?? '';

        for (const out of [rich, lesson]) {
            expect(out).toContain('<p>keep</p>');
            expect(out).toContain('<img src="https://cdn.example.com/a.png" alt="ok" />');
            expect(out).not.toContain('<svg');
            expect(out).not.toContain('<math');
            expect(out).not.toContain('<iframe');
            expect(out).not.toContain('<style');
            expect(out).not.toContain('onerror');
            expect(out).not.toContain('onload');
            expect(out).not.toContain('javascript:');
        }
    });

    it('rejects protocol-relative URLs and unsafe schemes (data:, vbscript:, mailto: on img)', () => {
        const payload = [
            '<a href="//evil.example/phish">proto-rel-a</a>',
            '<a href="vbscript:msgbox(1)">vb</a>',
            '<a href="data:text/html,<script>alert(1)</script>">data-a</a>',
            '<a href="mailto:support@milerdev.com">mail-ok</a>',
            '<img src="//evil.example/tracker.png" alt="proto-rel-img" />',
            '<img src="data:image/svg+xml,<svg onload=alert(1)>" alt="data-img" />',
            '<img src="mailto:test@example.com" alt="mailto-img" />',
        ].join('');

        const rich = sanitizeRichContent(payload);
        expect(rich).not.toContain('//evil.example');
        expect(rich).not.toContain('vbscript:');
        expect(rich).not.toContain('data:');
        expect(rich).toContain('href="mailto:support@milerdev.com"');
        expect(rich).not.toContain('src="mailto:');

        const lesson = prepareLessonContent(payload) ?? '';
        expect(lesson).not.toContain('//evil.example');
        expect(lesson).not.toContain('vbscript:');
        expect(lesson).not.toContain('data:');
        expect(lesson).not.toContain('<img');
        expect(lesson).toContain('href="mailto:support@milerdev.com"');
    });

    it('forces rel="noopener noreferrer" whenever target="_blank" is used and strips other targets', () => {
        const payload = [
            '<a href="https://example.com" target="_blank">blank-no-rel</a>',
            '<a href="https://example.com" target="_BLANK" rel="opener">blank-opener</a>',
            '<a href="https://example.com" target="_top">top-target</a>',
            '<a href="https://example.com">plain</a>',
        ].join('');

        for (const out of [sanitizeRichContent(payload), prepareLessonContent(payload) ?? '']) {
            expect(out).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">blank-no-rel</a>');
            expect(out).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer">blank-opener</a>');
            expect(out).toContain('<a href="https://example.com">top-target</a>');
            expect(out).not.toContain('rel="opener"');
            expect(out).not.toContain('target="_top"');
        }
    });

    it('strips arbitrary Tailwind/UI-spoofing classes while preserving hljs-* and code language-* classes', () => {
        const spoofed = '<div class="fixed inset-0 z-50 bg-white"><p class="text-red-500">fake</p><span class="fixed hljs-keyword function_ bg-black">const</span><code class="language-ts hljs-code fixed inset-0">x</code></div>';

        const rich = sanitizeRichContent(spoofed);
        expect(rich).toContain('<div><p>fake</p>');
        expect(rich).toContain('<span class="hljs-keyword function_">const</span>');
        expect(rich).toContain('<code class="language-ts hljs-code">x</code>');
        expect(rich).not.toContain('fixed');
        expect(rich).not.toContain('inset-0');
        expect(rich).not.toContain('z-50');
        expect(rich).not.toContain('bg-white');
        expect(rich).not.toContain('text-red-500');
        expect(rich).not.toContain('bg-black');

        // Round-trip: admin saves TipTap HTML through sanitizeRichContent -> learner renders through prepareLessonContent & getProcessedDocContent
        const saved = sanitizeRichContent('<pre class="evil-pre"><code class="language-ts evil-code">function greet() { return 42; }</code></pre>');
        expect(saved).toContain('<pre><code class="language-ts">');
        expect(saved).not.toContain('evil-pre');
        expect(saved).not.toContain('evil-code');

        const renderedLesson = prepareLessonContent(saved) ?? '';
        expect(renderedLesson).toContain('<pre data-language="ts"><code>');
        expect(renderedLesson).toContain('hljs-keyword');
        expect(renderedLesson).toContain('hljs-title function_');
        expect(renderedLesson).toContain('hljs-number');

        const renderedDoc = getProcessedDocContent(saved);
        expect(renderedDoc).toContain('<pre data-language="ts"><code>');
        expect(renderedDoc).toContain('hljs-keyword');
        expect(renderedDoc).toContain('hljs-title function_');
    });
});
