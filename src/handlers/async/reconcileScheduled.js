/**
 * @fileoverview Hourly scheduled reconciler: retries failed/pending graph ingests
 * and archives stale low-confidence proposals older than 30 days.
 */

import { loadConfig } from '../../core/config.js';
import { isGraphEligible } from '../../core/graphEligibility.js';
import { listAllDecisions, updateDecision } from '../../store/decisions.js';
import { getIngestState } from '../../store/ingestState.js';
import { createTimer } from '../../utils/logger.js';
import { isWithinDays } from '../../utils/time.js';
import { enqueueGraphIngest } from './enqueueIngest.js';

/**
 * Hourly scheduled trigger handler.
 */
export async function reconcileScheduled() {
  const timer = createTimer('reconcile.hourly');
  const [config, ingestState, allDecisions] = await Promise.all([
    loadConfig(),
    getIngestState(),
    listAllDecisions({ maxItems: 500 }),
  ]);

  let staleDismissed = 0;
  let hasRemovals = false;
  /** @type {Set<string>} */
  const needsIngest = new Set(ingestState.pendingIds || []);

  for (const d of allDecisions) {
    // Auto-dismiss stale heuristic proposals older than 30 days with low confidence
    if (
      d.status === 'proposed' &&
      d.detection === 'heuristic' &&
      d.confidence < 0.6 &&
      !isWithinDays(d.updatedAt || d.createdAt, 30)
    ) {
      await updateDecision(d.id, { status: 'dismissed' });
      staleDismissed += 1;
      if (d.graph?.ingested === true) {
        needsIngest.add(d.id);
        hasRemovals = true;
      }
      continue;
    }

    if (
      isGraphEligible(d, config) &&
      (!d.graph?.ingested || (d.graph?.lastSeq || 0) < d.seq)
    ) {
      needsIngest.add(d.id);
    } else if (!isGraphEligible(d, config) && d.graph?.ingested === true) {
      needsIngest.add(d.id);
      hasRemovals = true;
    }
  }

  let queued = 0;
  if (needsIngest.size > 0 && ingestState.connectionId) {
    const res = await enqueueGraphIngest([...needsIngest], {
      operationType: 'NORMAL',
      force: hasRemovals,
    });
    queued = res.queued || 0;
  }

  timer.done({
    totalDecisions: allDecisions.length,
    staleDismissed,
    queuedForIngest: queued,
    outcome: 'ok',
  });
}
