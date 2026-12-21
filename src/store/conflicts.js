/**
 * @fileoverview Persisted conflict record store backed by `@forge/kvs`.
 * Records live under `conflict:<ISSUE_KEY>:<decisionId>`.
 */

import { kvs, WhereConditions } from '@forge/kvs';
import { sanitizeText } from '../core/sanitize.js';
import { nowIso } from '../utils/time.js';

const CONFLICT_PREFIX = 'conflict:';

/**
 * @typedef {'open'|'confirmed'|'dismissed'} ConflictStatus
 *
 * @typedef {Object} ConflictRecord
 * @property {string} id
 * @property {string} issueKey
 * @property {string} projectKey
 * @property {string} decisionId
 * @property {string} decisionTitle
 * @property {string} decisionUrl
 * @property {string} issueSummary
 * @property {string} issueUrl
 * @property {number} score
 * @property {string} reason
 * @property {string[]} matchedTerms
 * @property {ConflictStatus} status
 * @property {string} detectedAt
 * @property {string} updatedAt
 */

/**
 * Builds the canonical conflict record ID.
 *
 * @param {string} issueKey
 * @param {string} decisionId
 * @returns {string}
 */
export function conflictRecordId(issueKey, decisionId) {
  return `${String(issueKey || '').trim().toUpperCase()}:${String(decisionId || '').trim()}`;
}

/**
 * Lists persisted conflict records with optional project and status filters, newest first.
 *
 * @param {{ projectKey?: string, status?: string, limit?: number }} [options]
 * @returns {Promise<ConflictRecord[]>}
 */
export async function listConflictRecords({ projectKey, status, limit = 200 } = {}) {
  const proj = projectKey ? projectKey.trim().toUpperCase() : '';
  const maxScan = Math.max(100, Math.min(200, Number(limit) || 200));
  /** @type {ConflictRecord[]} */
  const collected = [];
  let cursor;

  do {
    let q = kvs
      .query()
      .where('key', WhereConditions.beginsWith(CONFLICT_PREFIX))
      .limit(100);
    if (cursor) {
      q = q.cursor(cursor);
    }
    const res = await q.getMany();
    for (const r of res.results || []) {
      const rec = /** @type {ConflictRecord} */ (r.value);
      if (!rec || !rec.id) continue;
      if (proj && rec.projectKey !== proj) continue;
      if (status && rec.status !== status) continue;
      collected.push(rec);
    }
    cursor = collected.length < maxScan ? res.nextCursor : undefined;
  } while (cursor);

  return collected
    .sort((a, b) => String(b.updatedAt || b.detectedAt || '').localeCompare(String(a.updatedAt || a.detectedAt || '')))
    .slice(0, limit);
}

/**
 * Syncs the persisted conflict records for a single Jira issue after running `findConflicts`.
 * - Creates or refreshes `open` records for current candidates.
 * - Never overwrites `confirmed` or `dismissed` records.
 * - Removes stale `open` records that no longer match.
 *
 * @param {{
 *   issueKey: string,
 *   projectKey: string,
 *   issueSummary?: string,
 *   issueUrl?: string,
 *   candidates: Array<{
 *     decisionId: string,
 *     decisionTitle?: string,
 *     decisionUrl?: string,
 *     score: number,
 *     reason: string,
 *     matchedTerms?: string[]
 *   }>
 * }} params
 */
export async function syncIssueConflicts({
  issueKey,
  projectKey,
  issueSummary = '',
  issueUrl = '',
  candidates = [],
}) {
  const normIssue = String(issueKey || '').trim().toUpperCase();
  const normProject = String(projectKey || normIssue.split('-')[0] || '').trim().toUpperCase();
  if (!normIssue) return;

  const prefix = `${CONFLICT_PREFIX}${normIssue}:`;
  const existingRes = await kvs
    .query()
    .where('key', WhereConditions.beginsWith(prefix))
    .limit(100)
    .getMany();

  /** @type {Map<string, ConflictRecord>} */
  const existingMap = new Map();
  for (const row of existingRes.results || []) {
    const rec = /** @type {ConflictRecord} */ (row.value);
    if (rec?.id) existingMap.set(rec.id, rec);
  }

  const now = nowIso();
  const seenIds = new Set();

  for (const cand of candidates) {
    if (!cand?.decisionId) continue;
    const id = conflictRecordId(normIssue, cand.decisionId);
    seenIds.add(id);
    const prev = existingMap.get(id);

    // Never overwrite confirmed or dismissed decisions
    if (prev && (prev.status === 'confirmed' || prev.status === 'dismissed')) {
      continue;
    }

    /** @type {ConflictRecord} */
    const next = {
      id,
      issueKey: normIssue,
      projectKey: normProject,
      decisionId: cand.decisionId,
      decisionTitle: sanitizeText(cand.decisionTitle || prev?.decisionTitle || '', 120),
      decisionUrl: cand.decisionUrl || prev?.decisionUrl || '',
      issueSummary: sanitizeText(issueSummary || prev?.issueSummary || '', 120),
      issueUrl: issueUrl || prev?.issueUrl || '',
      score: Number(Number(cand.score || 0).toFixed(3)),
      reason: sanitizeText(cand.reason || '', 220),
      matchedTerms: Array.isArray(cand.matchedTerms) ? cand.matchedTerms.slice(0, 8) : [],
      status: 'open',
      detectedAt: prev?.detectedAt || now,
      updatedAt: now,
    };
    await kvs.set(`${CONFLICT_PREFIX}${id}`, next);
  }

  // Delete stale `open` records that no longer match
  for (const [id, prev] of existingMap.entries()) {
    if (!seenIds.has(id) && prev.status === 'open') {
      await kvs.delete(`${CONFLICT_PREFIX}${id}`);
    }
  }
}

/**
 * Updates (or creates) a conflict record's status (`open` | `confirmed` | `dismissed`).
 *
 * @param {string} issueKey
 * @param {string} decisionId
 * @param {ConflictStatus} status
 * @returns {Promise<ConflictRecord>}
 */
export async function updateConflictStatus(issueKey, decisionId, status) {
  const normIssue = String(issueKey || '').trim().toUpperCase();
  const id = conflictRecordId(normIssue, decisionId);
  const key = `${CONFLICT_PREFIX}${id}`;
  const prev = /** @type {ConflictRecord | undefined} */ (await kvs.get(key));
  const now = nowIso();
  /** @type {ConflictRecord} */
  const next = {
    id,
    issueKey: normIssue,
    projectKey: prev?.projectKey || normIssue.split('-')[0] || '',
    decisionId,
    decisionTitle: prev?.decisionTitle || '',
    decisionUrl: prev?.decisionUrl || '',
    issueSummary: prev?.issueSummary || '',
    issueUrl: prev?.issueUrl || '',
    score: prev?.score ?? 0,
    reason: prev?.reason || '',
    matchedTerms: prev?.matchedTerms || [],
    status,
    detectedAt: prev?.detectedAt || now,
    updatedAt: now,
  };
  await kvs.set(key, next);
  return next;
}
