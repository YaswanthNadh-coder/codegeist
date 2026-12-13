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
