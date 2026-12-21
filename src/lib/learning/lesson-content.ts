import 'server-only';

import sanitizeHtml from 'sanitize-html';
import {
  enforceSafeAnchorTarget,
  highlightCodeBlocks,
  htmlToPlainText,
  RICH_CONTENT_ALLOWED_CLASSES,
} from '@/lib/security/sanitize';

const NON_TEXT_CONTENT = /<(?:img|hr)\b/i;

const LESSON_ALLOWED_TAGS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'br', 'hr',
  'ul', 'ol', 'li',
  'strong', 'b', 'em', 'i', 'u', 's', 'del',
  'a', 'img',
  'blockquote', 'pre', 'code',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'div', 'span',
];

const LESSON_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: LESSON_ALLOWED_TAGS,
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height'],
    pre: ['data-language'],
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
  exclusiveFilter: (frame) => frame.tag === 'img' && !frame.attribs.src,
};

const COPY_ICON_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapLessonCodeBlocks(html: string): string {
  return html.replace(
    /<pre(?:\s+data-language="([^"]*)")?>([\s\S]*?)<\/pre>/g,
    (match, rawLanguage: string | undefined) => {
      const language = rawLanguage?.trim() ?? '';
      const langBadge = language
        ? `<span class="lesson-code-lang">${escapeHtmlText(language)}</span>`
        : '';
      return `<div class="lesson-code-block"><div class="lesson-code-toolbar">${langBadge}<button type="button" class="lesson-code-copy" data-copy-code="">${COPY_ICON_SVG}<span>คัดลอกโค้ด</span></button></div>${match}</div>`;
    },
  );
}

/**
 * Rich text editors often store empty markup such as "<p></p>" or "<p><br></p>".
 * Highlight code blocks and sanitize server-side, wrapping sanitized code blocks
 * in their toolbar shell so hydration binds copy handlers in place without moving
 * <pre> nodes (preserving LCP). Returns HTML only when visible text or allowed media remains.
 */
export function prepareLessonContent(html: string | null | undefined): string | null {
  if (!html || !html.trim()) return null;
  const highlighted = highlightCodeBlocks(html);
  const sanitized = sanitizeHtml(highlighted, LESSON_SANITIZE_OPTIONS);
  if (!sanitized.trim()) return null;
  if (NON_TEXT_CONTENT.test(sanitized)) return wrapLessonCodeBlocks(sanitized);
  const plainText = htmlToPlainText(sanitized)
    .replace(/&nbsp;/gi, ' ')
    .replace(/\u00a0/g, ' ')
    .trim();
  return plainText.length > 0 ? wrapLessonCodeBlocks(sanitized) : null;
}
