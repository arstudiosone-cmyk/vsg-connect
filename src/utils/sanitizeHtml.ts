import DOMPurify from 'dompurify';

const SAFE_RICH_TEXT_CONFIG = {
  ALLOWED_TAGS: ['b', 'strong', 'i', 'em', 'p', 'br', 'ul', 'ol', 'li', 'a'],
  ALLOWED_ATTR: ['href', 'title', 'target', 'rel'],
  ALLOW_DATA_ATTR: false,
  ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:|\/(?!\/))/i,
};

/**
 * Strips all HTML tags and unsafe attributes for plain-text rendering contexts
 * (reviews, marketplace descriptions, titles, summaries).
 */
export function sanitizePlainText(raw: string | undefined | null): string {
  if (!raw) return '';
  if (typeof window === 'undefined') {
    return raw.replace(/<[^>]*>/g, '').trim();
  }
  return DOMPurify.sanitize(raw, {
    ALLOWED_TAGS: [],
    ALLOWED_ATTR: [],
    ALLOW_DATA_ATTR: false,
  }).trim();
}

/**
 * Sanitizes rich text HTML using DOMPurify with a strict tag and URI allowlist.
 * Guarantees no scripts, event handlers, iframes, or javascript:/data: URIs survive.
 */
export function sanitizeRichTextHtml(raw: string | undefined | null): string {
  if (!raw) return '';
  if (typeof window === 'undefined') {
    return raw.replace(/<[^>]*>/g, '').trim();
  }
  const clean = DOMPurify.sanitize(raw, SAFE_RICH_TEXT_CONFIG);
  return clean.replace(/<a\b(?![^>]*\brel=)[^>]*>/gi, (match) =>
    match.replace(/>$/, ' rel="noopener noreferrer" target="_blank">'),
  );
}
