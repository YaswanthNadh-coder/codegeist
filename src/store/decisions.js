/**
 * @fileoverview Decision CRUD, secondary indexes, and token search backed by `@forge/kvs`.
 */

import { kvs, WhereConditions } from '@forge/kvs';
import { createDecisionRecord } from '../core/decisionModel.js';
import { computeIdf, similarity, tokenize } from '../core/similarity.js';
import { logWarn } from '../utils/logger.js';
import { normalizeTitle } from '../utils/text.js';
import { nowIso, toEpochMs } from '../utils/time.js';
import { nextSeq } from './seq.js';

const DEC_PREFIX = 'decision:';
const PROJ_IDX_PREFIX = 'idx:proj:';
const ISSUE_IDX_PREFIX = 'idx:issue:';
const SRC_IDX_PREFIX = 'idx:src:';

/**
 * @typedef {import('../core/decisionModel.js').Decision} Decision
 */

/**
 * Computes a stable deduplication key for a decision's source.
 *
 * @param {{ type?: string, commentId?: string, pageId?: string, issueKey?: string }} source
 * @param {string} title
 * @returns {string}
 */
export function buildSourceDedupeKey(source, title) {
  if (source?.commentId) {
    return `${source.type || 'comment'}:comment:${source.commentId}`;
  }
  if (source?.pageId) {
    return `confluence:page:${source.pageId}:${normalizeTitle(title)}`;
  }
  if (source?.issueKey) {
    return `jira:issue:${source.issueKey}:${normalizeTitle(title)}`;
  }
  return `manual:${normalizeTitle(title)}`;
}

/**
 * Adds `decisionId` to an array index stored at `indexKey`, re-reading to verify
 * and retrying up to `maxRetries` times to mitigate concurrent read-modify-write races.
 *
 * @param {string} indexKey
 * @param {string} decisionId
 * @param {number} [maxRetries=3]
 */
export async function addToIndex(indexKey, decisionId, maxRetries = 3) {
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const existing = /** @type {string[] | undefined} */ (await kvs.get(indexKey));
    const list = Array.isArray(existing) ? [...existing] : [];
    if (list.includes(decisionId)) return;

    list.push(decisionId);
    await kvs.set(indexKey, list);

    const verified = /** @type {string[] | undefined} */ (await kvs.get(indexKey));
    if (Array.isArray(verified) && verified.includes(decisionId)) {
      return;
    }
  }
}

/**
 * Fetches decisions by ID array using `kvs.batchGet` in chunks of 25.
 *
 * @param {string[]} ids
 * @returns {Promise<Decision[]>}
 */
async function getManyByIds(ids) {
  if (!ids || ids.length === 0) return [];
  const uniqueIds = [...new Set(ids)];
  /** @type {Decision[]} */
  const out = [];

  for (let i = 0; i < uniqueIds.length; i += 25) {
    const chunk = uniqueIds.slice(i, i + 25).map((id) => ({ key: `${DEC_PREFIX}${id}` }));
    const res = await kvs.batchGet(chunk);
    for (const item of res?.successfulKeys || []) {
      if (item?.value) {
        out.push(/** @type {Decision} */ (item.value));
      }
    }
  }
  return out;
}

/**
 * Looks up an existing decision by its source dedupe key.
 *
 * @param {{ type?: string, commentId?: string, pageId?: string, issueKey?: string }} source
 * @param {string} title
 * @returns {Promise<Decision | null>}
 */
export async function findDecisionBySource(source, title) {
  const dedupeKey = buildSourceDedupeKey(source, title);
  const existingId = /** @type {string | undefined} */ (
    await kvs.get(`${SRC_IDX_PREFIX}${dedupeKey}`)
  );
  if (!existingId) return null;
  return getDecision(existingId);
}

/**
 * Creates a new decision (or returns/updates existing if dedupe key matches).
 *
 * @param {Record<string, any>} input
 * @returns {Promise<{ decision: Decision, created: boolean }>}
 */
export async function createOrMergeDecision(input) {
  const existing = await findDecisionBySource(input.source || {}, input.title || '');
  if (existing) {
    return { decision: existing, created: false };
  }

  const seq = await nextSeq();
  const decision = createDecisionRecord(input, seq);
  await kvs.set(`${DEC_PREFIX}${decision.id}`, decision);

  const dedupeKey = buildSourceDedupeKey(decision.source, decision.title);
  await kvs.set(`${SRC_IDX_PREFIX}${dedupeKey}`, decision.id);

  if (decision.scope.projectKey) {
    await addToIndex(`${PROJ_IDX_PREFIX}${decision.scope.projectKey}`, decision.id);
  }
  for (const issueKey of decision.relatedIssueKeys) {
    await addToIndex(`${ISSUE_IDX_PREFIX}${issueKey}`, decision.id);
  }

  return { decision, created: true };
}

/**
 * Retrieves a decision by ID.
 *
 * @param {string} id
 * @returns {Promise<Decision | null>}
 */
export async function getDecision(id) {
  if (!id) return null;
  const val = await kvs.get(`${DEC_PREFIX}${id}`);
  return val ? /** @type {Decision} */ (val) : null;
}

/**
 * Updates an existing decision, bumping `seq` and `updatedAt`.
 *
 * @param {string} id
 * @param {Partial<Decision>} patch
 * @returns {Promise<Decision | null>}
 */
export async function updateDecision(id, patch) {
  const current = await getDecision(id);
  if (!current) return null;

  const seq = await nextSeq();
  const merged = createDecisionRecord(
    {
      ...current,
      ...patch,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: nowIso(),
      scope: {
        ...current.scope,
        ...(patch.scope || {}),
      },
      source: {
        ...current.source,
        ...(patch.source || {}),
      },
      graph: {
        ...current.graph,
        ...(patch.graph || {}),
      },
    },
    seq
  );

  await kvs.set(`${DEC_PREFIX}${merged.id}`, merged);
  if (merged.scope.projectKey) {
    await addToIndex(`${PROJ_IDX_PREFIX}${merged.scope.projectKey}`, merged.id);
  }
  for (const issueKey of merged.relatedIssueKeys) {
    await addToIndex(`${ISSUE_IDX_PREFIX}${issueKey}`, merged.id);
  }

  return merged;
}

/**
 * Records graph bookkeeping (ingested flag / last ingested seq) WITHOUT bumping `seq` or `updatedAt`,
 * so ingestion never makes a decision look "changed" again.
 *
 * @param {string} id
 * @param {{ ingested: boolean, lastSeq?: number }} graphState
 * @returns {Promise<Decision | null>}
 */
export async function setGraphState(id, graphState) {
  const current = await getDecision(id);
  if (!current) return null;
  const next = { ...current, graph: { ...current.graph, ...graphState } };
  await kvs.set(`${DEC_PREFIX}${id}`, next);
  return next;
}

/**
 * Lists all decisions for a given Jira project key, sorted newest first.
 *
 * @param {string} projectKey
 * @returns {Promise<Decision[]>}
 */
export async function listDecisionsByProject(projectKey) {
  if (!projectKey) return [];
  const ids = /** @type {string[] | undefined} */ (
    await kvs.get(`${PROJ_IDX_PREFIX}${projectKey.trim().toUpperCase()}`)
  );
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const list = await getManyByIds(ids);
  return list.sort((a, b) => toEpochMs(b.decidedAt) - toEpochMs(a.decidedAt));
}

/**
 * Lists all decisions referencing a given Jira issue key.
 *
 * @param {string} issueKey
 * @returns {Promise<Decision[]>}
 */
export async function listDecisionsByIssue(issueKey) {
  if (!issueKey) return [];
  const ids = /** @type {string[] | undefined} */ (
    await kvs.get(`${ISSUE_IDX_PREFIX}${issueKey.trim().toUpperCase()}`)
  );
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const list = await getManyByIds(ids);
  return list.sort((a, b) => toEpochMs(b.decidedAt) - toEpochMs(a.decidedAt));
}

/**
 * Scans stored decisions via KVS prefix query up to `maxItems`, returning `{ decisions, truncated }`.
 *
 * @param {{ maxItems?: number }} [options]
 * @returns {Promise<{ decisions: Decision[], truncated: boolean }>}
 */
export async function listAllDecisionsWithMeta({ maxItems = 500 } = {}) {
  /** @type {Decision[]} */
  const out = [];
  let cursor;
  let truncated = false;

  do {
    let q = kvs
      .query()
      .where('key', WhereConditions.beginsWith(DEC_PREFIX))
      .limit(100);
    if (cursor) {
      q = q.cursor(cursor);
    }
    const page = await q.getMany();
    const results = page.results || [];
    for (let idx = 0; idx < results.length; idx += 1) {
      const item = results[idx];
      if (!item?.value) continue;
      if (out.length >= maxItems) {
        truncated = true;
        break;
      }
      out.push(/** @type {Decision} */ (item.value));
    }
    if (out.length >= maxItems && page.nextCursor) {
      truncated = true;
    }
    cursor = !truncated && out.length < maxItems ? page.nextCursor : undefined;
  } while (cursor);

  if (truncated) {
    logWarn('store.decisions.truncated', { maxItems, outcome: 'truncated' });
  }

  return {
    decisions: out.sort((a, b) => toEpochMs(b.decidedAt) - toEpochMs(a.decidedAt)),
    truncated,
  };
}

/**
 * Scans all stored decisions via KVS prefix query (capped at `maxItems`).
 *
 * @param {{ maxItems?: number }} [options]
 * @returns {Promise<Decision[]>}
 */
export async function listAllDecisions({ maxItems = 500 } = {}) {
  const { decisions } = await listAllDecisionsWithMeta({ maxItems });
  return decisions;
}

/**
 * Searches decisions by keyword query with optional project/status filters.
 *
 * @param {{
 *   query?: string,
 *   projectKey?: string,
 *   status?: string,
 *   limit?: number
 * }} params
 * @returns {Promise<Array<{ decision: Decision, score: number, matchedTerms: string[] }>>}
 */
export async function searchDecisions({ query = '', projectKey, status, limit = 10 } = {}) {
  const pool = projectKey
    ? await listDecisionsByProject(projectKey)
    : await listAllDecisions({ maxItems: 400 });

  const filtered = status ? pool.filter((d) => d.status === status) : pool;
  if (!query || !query.trim()) {
    return filtered.slice(0, limit).map((decision) => ({
      decision,
      score: 1,
      matchedTerms: [],
    }));
  }

  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) {
    return filtered.slice(0, limit).map((decision) => ({
      decision,
      score: 0.5,
      matchedTerms: [],
    }));
  }

  const idf = computeIdf([queryTokens, ...filtered.map((d) => d.tokens || [])]);
  const lowerQuery = query.toLowerCase();

  const scored = filtered
    .map((decision) => {
      const { score, matchedTerms } = similarity(queryTokens, decision.tokens || [], idf);
      const substringBoost =
        decision.title.toLowerCase().includes(lowerQuery) ||
        decision.summary.toLowerCase().includes(lowerQuery)
          ? 0.25
          : 0;
      const total = Math.min(1, Number((score + substringBoost).toFixed(3)));
      return { decision, score: total, matchedTerms };
    })
    .filter((r) => r.score > 0.05)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, limit);
}

/**
 * Removes `decisionId` from an array index stored at `indexKey`.
 *
 * @param {string} indexKey
 * @param {string} decisionId
 */
export async function removeFromIndex(indexKey, decisionId) {
  const existing = /** @type {string[] | undefined} */ (await kvs.get(indexKey));
  if (!Array.isArray(existing) || !existing.includes(decisionId)) return;
  const next = existing.filter((id) => id !== decisionId);
  await kvs.set(indexKey, next);
}

/**
 * Deletes a stored decision record and removes its entries from project, issue, and source indexes.
 *
 * @param {string} id
 * @returns {Promise<boolean>} true if the record existed and was deleted
 */
export async function deleteDecision(id) {
  if (!id) return false;
  const current = await getDecision(id);
  if (!current) return false;

  await kvs.delete(`${DEC_PREFIX}${id}`);
  const dedupeKey = buildSourceDedupeKey(current.source || {}, current.title || '');
  await kvs.delete(`${SRC_IDX_PREFIX}${dedupeKey}`);

  if (current.scope?.projectKey) {
    await removeFromIndex(`${PROJ_IDX_PREFIX}${current.scope.projectKey}`, id);
  }
  for (const issueKey of current.relatedIssueKeys || []) {
    await removeFromIndex(`${ISSUE_IDX_PREFIX}${issueKey}`, id);
  }
  return true;
}

/**
 * Marks a decision as superseded by another decision.
 *
 * @param {{ decisionId: string, newDecisionId: string }} params
 * @returns {Promise<Decision | null>}
 */
export async function markSuperseded({ decisionId, newDecisionId }) {
  const updated = await updateDecision(decisionId, {
    status: 'superseded',
    supersededBy: newDecisionId,
  });
  if (updated && newDecisionId) {
    const newer = await getDecision(newDecisionId);
    if (newer && !newer.supersedes) {
      await updateDecision(newDecisionId, { supersedes: decisionId });
    }
  }
  return updated;
}
