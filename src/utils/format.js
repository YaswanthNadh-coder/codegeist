/**
 * @fileoverview Pure formatting helpers for relative timestamps and safe user display names.
 */

/**
 * Formats an ISO-8601 timestamp as a compact relative label (`just now`, `3 min ago`,
 * `2h ago`, `5d ago`) or `YYYY-MM-DD` when older than 30 days.
 *
 * @param {string | null | undefined} iso
 * @param {number} [nowMs]
 * @returns {string}
 */
export function formatRelative(iso, nowMs = Date.now()) {
  if (!iso || typeof iso !== 'string') return '—';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '—';

  const diffMs = Math.max(0, nowMs - parsed);
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'just now';

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 30) return `${diffDays}d ago`;

  return iso.slice(0, 10);
}

/**
 * Returns a resolved human-readable display name, never exposing a raw Atlassian `accountId`.
 *
 * @param {string | null | undefined} displayName
 * @param {string | null | undefined} accountId
 * @returns {string}
 */
export function displayNameOrFallback(displayName, accountId) {
  const cleanName = typeof displayName === 'string' ? displayName.trim() : '';
  const cleanId = typeof accountId === 'string' ? accountId.trim() : '';
  if (!cleanName || (cleanId && cleanName === cleanId)) {
    return 'Unknown user';
  }
  return cleanName;
}
