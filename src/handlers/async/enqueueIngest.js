/**
 * @fileoverview Helper to enqueue decision IDs for asynchronous Teamwork Graph ingestion.
 */

import { Queue } from '@forge/events';
import { loadConfig } from '../../core/config.js';
import { addPendingIngestIds, getIngestState } from '../../store/ingestState.js';
import { logError, logEvent } from '../../utils/logger.js';

export const GRAPH_INGEST_QUEUE_KEY = 'graph-ingest-queue';

const ingestQueue = new Queue({ key: GRAPH_INGEST_QUEUE_KEY });

/**
 * Enqueues decision IDs onto `graph-ingest-queue` if graph ingestion is enabled
 * and a graph connection exists.
 *
 * @param {string[]} decisionIds
 * @param {{ operationType?: 'NORMAL' | 'BACKFILL', force?: boolean }} [options]
 */
export async function enqueueGraphIngest(
  decisionIds,
  { operationType = 'NORMAL', force = false } = {}
) {
  if (!Array.isArray(decisionIds) || decisionIds.length === 0) return { queued: 0 };

  const [config, ingestState] = await Promise.all([loadConfig(), getIngestState()]);
  if (!force && !config.graphIngestion) {
    return { queued: 0, reason: 'graphIngestion_disabled' };
  }
  if (!ingestState.connectionId) {
    await addPendingIngestIds(decisionIds);
    return { queued: 0, reason: 'no_connection' };
  }

  await addPendingIngestIds(decisionIds);

  const chunks = [];
  for (let i = 0; i < decisionIds.length; i += 50) {
    chunks.push({
      body: {
        decisionIds: decisionIds.slice(i, i + 50),
        operationType,
      },
    });
  }

  try {
    await ingestQueue.push(chunks);
    logEvent('graph.enqueue.ok', { count: decisionIds.length, operationType, outcome: 'ok' });
    return { queued: decisionIds.length };
  } catch (err) {
    logError('graph.enqueue.error', err, { count: decisionIds.length });
    return { queued: 0, error: err instanceof Error ? err.message : String(err) };
  }
}
