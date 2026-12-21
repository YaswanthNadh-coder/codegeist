/**
 * @fileoverview Stores (issueKey, decisionId) conflict dismissals and auto-comment markers.
 */

import { kvs, WhereConditions } from '@forge/kvs';
import { nowIso } from '../utils/time.js';

const DISMISS_PREFIX = 'dismissal:';
const AUTOCOMMENT_PREFIX = 'autocomment:';

/**
 * Records dismissal of a possible conflict for `(issueKey, decisionId)`.
 *
 * @param {{ issueKey: string, decisionId: string, dismissedBy?: string, reason?: string }} params
 */
export async function dismissConflict({ issueKey, decisionId, dismissedBy = '', reason = '' }) {
  const key = `${DISMISS_PREFIX}${issueKey.toUpperCase()}:${decisionId}`;
  await kvs.set(key, {
    issueKey: issueKey.toUpperCase(),
    decisionId,
    dismissedBy,
    reason,
    dismissedAt: nowIso(),
  });
}

/**
 * Lists all conflict dismissals for a given Jira issue.
 *
 * @param {string} issueKey
 * @returns {Promise<Array<{ issueKey: string, decisionId: string, dismissedBy?: string, dismissedAt: string }>>}
 */
export async function listDismissalsForIssue(issueKey) {
  if (!issueKey) return [];
  const prefix = `${DISMISS_PREFIX}${issueKey.toUpperCase()}:`;
  const res = await kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100).getMany();
  return (res.results || []).map((r) => /** @type {any} */ (r.value)).filter(Boolean);
}

/**
 * Records that an auto-comment was already posted for `(issueKey, decisionId)` so we never spam.
 *
 * @param {string} issueKey
 * @param {string} decisionId
 * @returns {Promise<boolean>} true if not previously commented
 */
export async function claimAutoCommentSlot(issueKey, decisionId) {
  const key = `${AUTOCOMMENT_PREFIX}${issueKey.toUpperCase()}:${decisionId}`;
  const existing = await kvs.get(key);
  if (existing) return false;
  await kvs.set(key, { issueKey: issueKey.toUpperCase(), decisionId, commentedAt: nowIso() });
  return true;
}

/**
 * Stores the latest conflict check summary for observability on an issue.
 *
 * @param {string} issueKey
 * @param {unknown[]} conflicts
 */
export async function saveLastConflictCheck(issueKey, conflicts) {
  await kvs.set(`conflictcheck:${issueKey.toUpperCase()}`, {
    issueKey: issueKey.toUpperCase(),
    checkedAt: nowIso(),
    conflictCount: conflicts.length,
    decisionIds: conflicts.map((c) => /** @type {{ decisionId: string }} */ (c).decisionId),
  });
}

/**
 * Lists recent conflict check snapshots stored under `conflictcheck:*`, newest first.
 *
 * @param {number} [limit=20]
 * @returns {Promise<Array<{ issueKey: string, checkedAt: string, conflictCount: number, decisionIds: string[] }>>}
 */
export async function listRecentConflictChecks(limit = 20) {
  const res = await kvs
    .query()
    .where('key', WhereConditions.beginsWith('conflictcheck:'))
    .limit(100)
    .getMany();
  return (res.results || [])
    .map((r) => /** @type {any} */ (r.value))
    .filter((v) => v && v.issueKey)
    .sort((a, b) => String(b.checkedAt || '').localeCompare(String(a.checkedAt || '')))
    .slice(0, limit);
}
