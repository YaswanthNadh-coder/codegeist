/**
 * @fileoverview Async consumer for `graph-ingest-queue`. Batches decisions to Teamwork Graph.
 */

import { loadConfig } from '../../core/config.js';
import { isProjectAllowed, isSpaceAllowed } from '../../core/permissions.js';
import { ingestDecisions } from '../../integrations/graph.js';
import { getSiteBaseUrl } from '../../integrations/jira.js';
import { getDecision, updateDecision } from '../../store/decisions.js';
import { getIngestState } from '../../store/ingestState.js';
import { createTimer, logWarn } from '../../utils/logger.js';

/**
 * Processes a batch of `decisionIds` from `graph-ingest-queue` and ingests sanitized
 * projections into Teamwork Graph.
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
  if (!config.graphIngestion || !ingestState.connectionId) {
    logWarn('graph.consumer.skipped', {
      outcome: 'skipped',
      hasConnection: Boolean(ingestState.connectionId),
      graphIngestion: config.graphIngestion,
    });
    return;
  }

  const loaded = await Promise.all(decisionIds.map((id) => getDecision(id)));
  const allowFiltered = loaded.filter((d) => {
    if (!d) return false;
    if (d.scope?.projectKey && isProjectAllowed(d.scope.projectKey, config)) return true;
    if (d.source?.spaceKey && isSpaceAllowed(d.source.spaceKey, config)) return true;
    return false;
  });

  if (allowFiltered.length === 0) {
    timer.done({ outcome: 'no_allowlisted_decisions' });
    return;
  }

  const siteUrl = await getSiteBaseUrl().catch(() => '');
  const result = await ingestDecisions(ingestState.connectionId, allowFiltered, {
    siteUrl,
    operationType,
  });

  await Promise.all(
    result.succeededIds.map(async (id) => {
      const dec = allowFiltered.find((d) => d.id === id);
      if (dec) {
        await updateDecision(id, {
          graph: { ingested: true, lastSeq: dec.seq },
        });
      }
    })
  );

  timer.done({
    succeeded: result.succeededIds.length,
    rejected: result.rejectedIds.length,
    outcome: result.rejectedIds.length > 0 ? 'partial' : 'ok',
  });
}
