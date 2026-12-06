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
    img: ['http', 'https'],
  },
  allowProtocolRelative: false,
  transformTags: {
    a: enforceSafeAnchorTarget,
  },
  exclusiveFilter: (frame) => frame.tag === 'img' && !frame.attribs.src,
};

/**
 * Rich text editors often store empty markup such as "<p></p>" or "<p><br></p>".
 * Highlight code blocks and sanitize server-side, returning HTML only when visible
 * text or allowed media remains.
 */
export function prepareLessonContent(html: string | null | undefined): string | null {
  if (!html || !html.trim()) return null;
  const highlighted = highlightCodeBlocks(html);
  const sanitized = sanitizeHtml(highlighted, LESSON_SANITIZE_OPTIONS);
  if (!sanitized.trim()) return null;
  if (NON_TEXT_CONTENT.test(sanitized)) return sanitized;
  const plainText = htmlToPlainText(sanitized)
    .replace(/&nbsp;/gi, ' ')
    .replace(/\u00a0/g, ' ')
    .trim();
  return plainText.length > 0 ? sanitized : null;
}
