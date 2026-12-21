/**
 * @fileoverview Bounded ring buffer in Forge KVS storing the last 25 operational events
 * for the Activity & Health view. All text fields are redacted via `sanitizeText`.
 */

import { kvs } from '@forge/kvs';
import { sanitizeText } from '../core/sanitize.js';
import { nowIso } from '../utils/time.js';

const ACTIVITY_KEY = 'precedent:activity:v1';
const LAST_SEEN_KEY = 'precedent:last-seen:v1';
const MAX_EVENTS = 25;
const TRIGGER_SOURCES = new Set([
  'jira_comment',
  'jira_issue',
  'confluence_page',
  'confluence_comment',
]);

/**
 * @typedef {Object} ActivityEvent
 * @property {string} id
 * @property {string} ts
 * @property {string} type
 * @property {string} outcome
 * @property {string} [source]
 * @property {string} [projectKey]
 * @property {number} [score]
 * @property {string} [note]
 */

/**
 * Appends a sanitized event to the front of the activity ring buffer. Never throws.
 *
 * @param {{
 *   type: string,
 *   outcome: string,
 *   source?: string,
 *   projectKey?: string,
 *   score?: number,
 *   note?: string
 * }} entry
 */
export async function recordActivity(entry) {
  try {
    const existing = /** @type {ActivityEvent[] | undefined} */ (await kvs.get(ACTIVITY_KEY));
    const list = Array.isArray(existing) ? [...existing] : [];
    const ts = nowIso();
    /** @type {ActivityEvent} */
    const item = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ts,
      type: sanitizeText(entry.type, 48),
      outcome: sanitizeText(entry.outcome, 40),
      ...(entry.source ? { source: sanitizeText(entry.source, 48) } : {}),
      ...(entry.projectKey ? { projectKey: sanitizeText(entry.projectKey, 24).toUpperCase() } : {}),
      ...(typeof entry.score === 'number' && Number.isFinite(entry.score)
        ? { score: Number(entry.score.toFixed(2)) }
        : {}),
      ...(entry.note ? { note: sanitizeText(entry.note, 140) } : {}),
    };
    list.unshift(item);
    await kvs.set(ACTIVITY_KEY, list.slice(0, MAX_EVENTS));

    if (TRIGGER_SOURCES.has(entry.type)) {
      const prevSeen = /** @type {Record<string, string | null> | undefined} */ (
        await kvs.get(LAST_SEEN_KEY)
      );
      await kvs.set(LAST_SEEN_KEY, {
        ...(prevSeen || {}),
        [entry.type]: ts,
      });
    }
  } catch {
    // Activity logging is best-effort and must never break primary workflows.
  }
}

/**
 * Returns up to `limit` most recent activity events (newest first).
 *
 * @param {number} [limit=20]
 * @returns {Promise<ActivityEvent[]>}
 */
export async function listActivity(limit = 20) {
  try {
    const existing = /** @type {ActivityEvent[] | undefined} */ (await kvs.get(ACTIVITY_KEY));
    if (!Array.isArray(existing)) return [];
    return existing.slice(0, limit);
  } catch {
    return [];
  }
}

/**
 * Returns the last seen ISO timestamp for each product event trigger source,
 * stored independently of the 25-event ring buffer.
 *
 * @returns {Promise<{
 *   jira_comment: string | null,
 *   jira_issue: string | null,
 *   confluence_page: string | null,
 *   confluence_comment: string | null
 * }>}
 */
export async function getLastSeenBySource() {
  const defaults = {
    jira_comment: null,
    jira_issue: null,
    confluence_page: null,
    confluence_comment: null,
  };
  try {
    const stored = /** @type {Record<string, string | null> | undefined} */ (
      await kvs.get(LAST_SEEN_KEY)
    );
    return { ...defaults, ...(stored || {}) };
  } catch {
    return defaults;
  }
}
