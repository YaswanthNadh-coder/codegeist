/**
 * @fileoverview Tracks Teamwork Graph connector connectionId, pending IDs, and ingest diagnostics.
 */

import { kvs } from '@forge/kvs';
import { nowIso } from '../utils/time.js';

const INGEST_STATE_KEY = 'precedent:ingest-state:v1';

/**
 * @typedef {Object} IngestState
 * @property {string | null} connectionId
 * @property {'disconnected'|'connected'|'syncing'|'error'} status
 * @property {string | null} lastIngestAt
 * @property {number} lastSuccessCount
 * @property {number} lastRejectedCount
 * @property {string | null} lastError
 * @property {string[]} pendingIds
 * @property {number} totalIngested
 * @property {string} [updatedAt]
 */

/** @returns {IngestState} */
function defaultState() {
  return {
    connectionId: null,
    status: 'disconnected',
    lastIngestAt: null,
    lastSuccessCount: 0,
    lastRejectedCount: 0,
    lastError: null,
    pendingIds: [],
    totalIngested: 0,
  };
}

/** @returns {Promise<IngestState>} */
export async function getIngestState() {
  const stored = await kvs.get(INGEST_STATE_KEY);
  return { ...defaultState(), ...(/** @type {Partial<IngestState>} */ (stored || {})) };
}

/**
 * @param {Partial<IngestState>} patch
 * @returns {Promise<IngestState>}
 */
async function updateState(patch) {
  const current = await getIngestState();
  const next = {
    ...current,
    ...patch,
    updatedAt: nowIso(),
  };
  await kvs.set(INGEST_STATE_KEY, next);
  return next;
}

/**
 * Saves an active Teamwork Graph connection ID.
 *
 * @param {string} connectionId
 * @returns {Promise<IngestState>}
 */
export async function setConnectionId(connectionId) {
  return updateState({
    connectionId,
    status: 'connected',
    lastError: null,
  });
}

/**
 * Clears the Teamwork Graph connection state when deleted by an admin.
 *
 * @returns {Promise<IngestState>}
 */
export async function clearConnection() {
  return updateState({
    connectionId: null,
    status: 'disconnected',
    pendingIds: [],
    lastError: null,
  });
}

/**
 * Records decision IDs queued or retrying for graph ingestion.
 *
 * @param {string[]} ids
 * @returns {Promise<IngestState>}
 */
export async function addPendingIngestIds(ids) {
  const current = await getIngestState();
  const merged = [...new Set([...current.pendingIds, ...ids])].slice(0, 1000);
  return updateState({ pendingIds: merged });
}

/**
 * Records the result of a batch `graph.setObjects` call.
 *
 * @param {{ succeededIds: string[], rejectedIds: string[], errorMessage?: string | null }} result
 * @returns {Promise<IngestState>}
 */
export async function recordIngestResult({ succeededIds, rejectedIds, errorMessage = null }) {
  const current = await getIngestState();
  const doneSet = new Set(succeededIds);
  const remaining = current.pendingIds.filter((id) => !doneSet.has(id));
  for (const rId of rejectedIds) {
    if (!remaining.includes(rId)) remaining.push(rId);
  }

  return updateState({
    status: current.connectionId
      ? rejectedIds.length > 0 || errorMessage
        ? 'error'
        : 'connected'
      : 'disconnected',
    lastIngestAt: nowIso(),
    lastSuccessCount: succeededIds.length,
    lastRejectedCount: rejectedIds.length,
    lastError: errorMessage,
    pendingIds: remaining.slice(0, 1000),
    totalIngested: current.totalIngested + succeededIds.length,
  });
}

/**
 * Records the result of a batch `graph.deleteObjectsByExternalId` call.
 * Failed deletions remain in `pendingIds` for the hourly reconciler.
 *
 * @param {{ deletedIds: string[], failedIds: string[], errorMessage?: string | null }} result
 * @returns {Promise<IngestState>}
 */
export async function recordRemovalResult({ deletedIds, failedIds, errorMessage = null }) {
  const current = await getIngestState();
  const doneSet = new Set(deletedIds);
  const remaining = current.pendingIds.filter((id) => !doneSet.has(id));
  for (const fId of failedIds) {
    if (!remaining.includes(fId)) remaining.push(fId);
  }

  return updateState({
    status: current.connectionId
      ? failedIds.length > 0 || errorMessage
        ? 'error'
        : 'connected'
      : 'disconnected',
    lastIngestAt: nowIso(),
    lastError: errorMessage,
    pendingIds: remaining.slice(0, 1000),
  });
}
