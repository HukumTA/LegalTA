/**
 * Frontend Security Utilities: HTML Escaping & Safe URL Validation
 */

const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

/**
 * Safely escape untrusted strings before interpolating into HTML templates
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, ch => HTML_ESCAPE_MAP[ch]);
}

/**
 * Validate image/asset URLs to block javascript: or data: URI injection
 */
export function safeImageUrl(url, fallback = 'assets/najwa.jpg') {
  if (typeof url !== 'string') return fallback;
  const trimmed = url.trim();
  if (/^assets\/[a-zA-Z0-9._\-/]+$/.test(trimmed) && !trimmed.includes('..')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch (_) {
    // Invalid URL falls back safely
  }
  return fallback;
}
