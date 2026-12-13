/**
 * @fileoverview Async consumer for `graph-ingest-queue`. Batches decisions to Teamwork Graph
 * and deletes decisions that are no longer eligible.
 */

import { loadConfig } from '../../core/config.js';
import { partitionForGraph } from '../../core/graphEligibility.js';
import { deleteDecisionsFromGraph, ingestDecisions } from '../../integrations/graph.js';
import { getSiteBaseUrl } from '../../integrations/jira.js';
import { getDecision, setGraphState } from '../../store/decisions.js';
import { getIngestState } from '../../store/ingestState.js';
import { createTimer, logWarn } from '../../utils/logger.js';

/**
 * Processes a batch of `decisionIds` from `graph-ingest-queue`, ingesting eligible decisions
 * and removing previously ingested ones that lost eligibility.
 *
 * @param {{ body?: { decisionIds?: string[], operationType?: 'NORMAL' | 'BACKFILL' } }} event
 */
export async function graphIngestConsumer(event) {
  const timer = createTimer('graph.consumer');
  const body = event?.body || /** @type {any} */ (event) || {};
  const decisionIds = Array.isArray(body.decisionIds) ? body.decisionIds : [];
  const operationType = body.operationType === 'BACKFILL' ? 'BACKFILL' : 'NORMAL';

  if (decisionIds.length === 0) {
    timer.done({ outcome: 'empty' });
    return;
  }

  const [config, ingestState] = await Promise.all([loadConfig(), getIngestState()]);
  if (!ingestState.connectionId) {
    logWarn('graph.consumer.skipped', {
      outcome: 'skipped',
      hasConnection: false,
      graphIngestion: config.graphIngestion,
    });
    return;
  }

  const loaded = await Promise.all(decisionIds.map((id) => getDecision(id)));
  const { toIngest, toRemove } = partitionForGraph(loaded.filter(Boolean), config);

  if (toIngest.length === 0 && toRemove.length === 0) {
    timer.done({ outcome: 'no_eligible_decisions' });
    return;
  }

  let succeededCount = 0;
  let rejectedCount = 0;
  let deletedCount = 0;
  let deleteFailedCount = 0;

  if (config.graphIngestion && toIngest.length > 0) {
    const siteUrl = await getSiteBaseUrl().catch(() => '');
    const result = await ingestDecisions(ingestState.connectionId, toIngest, {
      siteUrl,
      operationType,
    });
    succeededCount = result.succeededIds.length;
    rejectedCount = result.rejectedIds.length;

    await Promise.all(
      result.succeededIds.map(async (id) => {
        const dec = toIngest.find((d) => d.id === id);
        if (dec) {
          await setGraphState(id, { ingested: true, lastSeq: dec.seq });
        }
      })
    );
  }

  if (toRemove.length > 0) {
    const removal = await deleteDecisionsFromGraph(
      ingestState.connectionId,
      toRemove.map((d) => d.id)
    );
    deletedCount = removal.deletedIds.length;
    deleteFailedCount = removal.failedIds.length;

    await Promise.all(
      removal.deletedIds.map((id) => setGraphState(id, { ingested: false }))
    );
  }

  timer.done({
    succeeded: succeededCount,
    rejected: rejectedCount,
    deleted: deletedCount,
    deleteFailed: deleteFailedCount,
    outcome: rejectedCount > 0 || deleteFailedCount > 0 ? 'partial' : 'ok',
  });
}
