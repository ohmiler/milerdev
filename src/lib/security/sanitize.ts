import sanitizeHtml from 'sanitize-html';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import go from 'highlight.js/lib/languages/go';
import graphql from 'highlight.js/lib/languages/graphql';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import markdown from 'highlight.js/lib/languages/markdown';
import php from 'highlight.js/lib/languages/php';
import plaintext from 'highlight.js/lib/languages/plaintext';
import python from 'highlight.js/lib/languages/python';
import ruby from 'highlight.js/lib/languages/ruby';
import rust from 'highlight.js/lib/languages/rust';
import shell from 'highlight.js/lib/languages/shell';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import { createLowlight } from 'lowlight';
import { SizeBoundedStringLruCache } from '@/lib/security/size-bounded-lru-cache';

const lowlight = createLowlight({
    bash,
    c,
    cpp,
    csharp,
    css,
    diff,
    go,
    graphql,
    java,
    javascript,
    json,
    kotlin,
    markdown,
    php,
    plaintext,
    python,
    ruby,
    rust,
    shell,
    sql,
    swift,
    typescript,
    xml,
    yaml,
});
const MAX_PROCESSED_HTML_CACHE_BYTES = 2 * 1024 * 1024;
const processedHtmlCache = new SizeBoundedStringLruCache(MAX_PROCESSED_HTML_CACHE_BYTES);

type HastNode = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

function hastToHtml(node: HastNode): string {
  if (node.type === 'text') return (node.value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  if (node.type === 'element') {
    const tag = node.tagName ?? 'span';
    const cls = Array.isArray(node.properties?.className) ? (node.properties!.className as string[]).join(' ') : '';
    const attrs = cls ? ` class="${cls}"` : '';
    const inner = (node.children ?? []).map(hastToHtml).join('');
    return `<${tag}${attrs}>${inner}</${tag}>`;
  }
  if (node.type === 'root') return (node.children ?? []).map(hastToHtml).join('');
  return '';
}

const SAFE_DATA_LANGUAGE_RE = /^[a-z0-9_+-]{1,40}$/i;

/**
 * Re-highlight <pre><code> blocks in an HTML string using lowlight (server-side).
 * Tiptap's getHTML() does not include hljs spans, so we process them here.
 */
export function highlightCodeBlocks(html: string): string {
  return html.replace(
    /<pre(?:[^>]*)><code(?:\s+class="language-([^"]*)")?>([\s\S]*?)<\/code><\/pre>/gi,
    (_match, lang: string | undefined, rawCode: string) => {
      const code = rawCode
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");
      try {
        const tree = lang && lowlight.registered(lang)
          ? lowlight.highlight(lang, code)
          : lowlight.highlightAuto(code);
        const highlighted = hastToHtml(tree as HastNode);
        const safeLang = lang && SAFE_DATA_LANGUAGE_RE.test(lang) ? lang : undefined;
        const langAttr = safeLang ? ` data-language="${safeLang}"` : '';
        return `<pre${langAttr}><code>${highlighted}</code></pre>`;
      } catch {
        return _match;
      }
    }
  );
}

/**
 * Strip all HTML tags and return plain text.
 * Safe alternative to .replace(/<[^>]*>/g, '')
 */
export function stripHtml(html: string): string {
    return sanitizeHtml(html, {
        allowedTags: [],
        allowedAttributes: {},
    }).trim();
}

// Tags that end a line or block of text; removing them must leave a space so words do not join.
const BLOCK_BOUNDARY = /<(?:br|hr|\/?(?:p|div|li|ul|ol|h[1-6]|blockquote|pre|tr|td|th|table|section|article))\b[^>]*>/gi;

/**
 * Plain text for React to render from rich HTML. stripHtml() returns escaped HTML (React would
 * show "&amp;"), and it joins the words on either side of a removed block tag.
 */
export function htmlToPlainText(html: string): string {
    return stripHtml(html.replace(BLOCK_BOUNDARY, ' $&'))
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Get a plain-text excerpt from HTML content.
 */
export function getExcerpt(html: string, maxLength: number = 200): string {
    const text = htmlToPlainText(html);
    if (text.length <= maxLength) return text;
    return text.slice(0, maxLength).trimEnd() + '...';
}

// Highlight.js v11 emits `hljs-*` token classes plus a fixed set of sub-scope suffixes.
// TipTap stores `<code class="language-*">` before server-side highlightCodeBlocks() runs.
export const RICH_CONTENT_ALLOWED_CLASSES: sanitizeHtml.IOptions['allowedClasses'] = {
    code: [/^hljs-[a-z0-9_-]+$/, /^language-[a-z0-9_+-]+$/i],
    span: [/^hljs-[a-z0-9_-]+$/, 'function_', 'class_', 'language_', 'constant_', 'inherited__'],
};

export const enforceSafeAnchorTarget: sanitizeHtml.Transformer = (tagName, attribs) => {
    const nextAttribs = { ...attribs };
    if (nextAttribs.target?.toLowerCase() === '_blank') {
        nextAttribs.target = '_blank';
        nextAttribs.rel = 'noopener noreferrer';
    } else {
        delete nextAttribs.target;
    }
    return { tagName, attribs: nextAttribs };
};

/**
 * Sanitize HTML allowing safe tags for rich content display.
 */
export function sanitizeRichContent(html: string): string {
    return sanitizeHtml(html, {
        allowedTags: [
            'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
            'p', 'br', 'hr',
            'ul', 'ol', 'li',
            'strong', 'b', 'em', 'i', 'u', 's',
            'a', 'img',
            'blockquote', 'pre', 'code',
            'table', 'thead', 'tbody', 'tr', 'th', 'td',
            'div', 'span',
        ],
        allowedAttributes: {
            'a': ['href', 'target', 'rel'],
            'img': ['src', 'alt', 'width', 'height'],
            'pre': ['data-language'],
        },
        allowedClasses: RICH_CONTENT_ALLOWED_CLASSES,
        allowedSchemes: ['http', 'https', 'mailto'],
        allowedSchemesByTag: {
            img: ['https'],
        },
        allowProtocolRelative: false,
        transformTags: {
            a: enforceSafeAnchorTarget,
            h1: 'h2',
        },
    });
}

function getCachedProcessedHtml(cacheKey: string, compute: () => string): string {
    const existing = processedHtmlCache.get(cacheKey);
    if (existing !== undefined) return existing;

    const value = compute();
    processedHtmlCache.set(cacheKey, value);
    return value;
}

export function getProcessedDocContent(html: string): string {
    return getCachedProcessedHtml(`doc:${html}`, () =>
        sanitizeRichContent(highlightCodeBlocks(html))
    );
}

export function getSanitizedRichContentCached(html: string): string {
    return getCachedProcessedHtml(`rich:${html}`, () => sanitizeRichContent(html));
}
