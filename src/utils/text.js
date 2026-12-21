/**
 * @fileoverview String normalization, truncation, and sentence helpers.
 */

/**
 * Truncates text to at most `maxLength` characters, appending an ellipsis if cut.
 *
 * @param {string} text
 * @param {number} maxLength
 * @returns {string}
 */
export function truncate(text, maxLength) {
  if (typeof text !== 'string') return '';
  const cleaned = text.trim();
  if (cleaned.length <= maxLength) return cleaned;
  if (maxLength <= 1) return cleaned.slice(0, maxLength);
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

/**
 * Truncates text to at most `maxLength` characters on a word boundary when possible,
 * avoiding mid-word cuts in titles and summaries.
 *
 * @param {string} text
 * @param {number} maxLength
 * @returns {string}
 */
export function truncateWords(text, maxLength) {
  if (typeof text !== 'string') return '';
  const cleaned = text.trim();
  if (cleaned.length <= maxLength) return cleaned;
  if (maxLength <= 1) return cleaned.slice(0, maxLength);
  const sliced = cleaned.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const boundary = lastSpace >= Math.floor(maxLength * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return `${boundary.replace(/[,;:\-–—]+$/, '').trimEnd()}…`;
}

/**
 * Collapses repeated whitespace into single spaces and trims ends.
 *
 * @param {string} text
 * @returns {string}
 */
export function collapseWhitespace(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Normalizes a decision title for deduplication comparisons.
 *
 * @param {string} title
 * @returns {string}
 */
export function normalizeTitle(title) {
  if (typeof title !== 'string') return '';
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Splits text into non-empty sentences or lines.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function splitSentences(text) {
  if (typeof text !== 'string') return [];
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
