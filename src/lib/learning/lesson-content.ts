import { htmlToPlainText, sanitizeRichContent } from '@/lib/security/sanitize';

const NON_TEXT_CONTENT = /<(?:img|hr)\b/i;

/**
 * Rich text editors often store empty markup such as "<p></p>" or "<p><br></p>".
 * Return sanitized HTML only when visible text or allowed media remains.
 */
export function prepareLessonContent(html: string | null | undefined): string | null {
  if (!html || !html.trim()) return null;
  const sanitized = sanitizeRichContent(html);
  if (!sanitized.trim()) return null;
  if (NON_TEXT_CONTENT.test(sanitized)) return sanitized;
  const plainText = htmlToPlainText(sanitized)
    .replace(/&nbsp;/gi, ' ')
    .replace(/\u00a0/g, ' ')
    .trim();
  return plainText.length > 0 ? sanitized : null;
}
