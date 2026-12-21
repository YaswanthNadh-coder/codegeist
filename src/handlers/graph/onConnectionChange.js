/**
 * @fileoverview Teamwork Graph connector lifecycle handler (`CREATED`, `UPDATED`, `DELETED`).
 */

import { loadConfig } from '../../core/config.js';
import { isGraphEligible } from '../../core/graphEligibility.js';
import { recordActivity } from '../../store/activity.js';
import { listAllDecisions, setGraphState } from '../../store/decisions.js';
import { clearConnection, setConnectionId } from '../../store/ingestState.js';
import { createTimer, logEvent } from '../../utils/logger.js';
import { enqueueGraphIngest } from '../async/enqueueIngest.js';

/**
 * Handles `graph:connector` `onConnectionChange` lifecycle events.
 * Note: On `DELETED`, Atlassian automatically removes ingested objects from Teamwork Graph.
 *
 * @param {any} request
 */
export async function onConnectionChange(request) {
  const timer = createTimer('graph.connection_change');
  const payload = request?.body || request || {};
  const action = String(payload.action || '').toUpperCase();
  const connectionId = payload.connectionId || payload.id || '';

  if (action === 'CREATED' || action === 'UPDATED') {
    if (connectionId) {
      await setConnectionId(String(connectionId));
    }
    if (action === 'CREATED') {
      const [config, decisions] = await Promise.all([
        loadConfig(),
        listAllDecisions({ maxItems: 500 }),
      ]);
      const allowListedIds = decisions
        .filter((d) => isGraphEligible(d, config))
        .map((d) => d.id);

      if (allowListedIds.length > 0) {
        await enqueueGraphIngest(allowListedIds, { operationType: 'BACKFILL' });
      }
      logEvent('graph.connection_created', {
        backfillCount: allowListedIds.length,
        outcome: 'ok',
      });
    }
    await recordActivity({
      type: 'graph_connection',
      outcome: action.toLowerCase(),
      source: 'connector',
      note: `Teamwork Graph connector ${action.toLowerCase()}`,
    });
    timer.done({ action, outcome: 'ok' });
    return { status: 'SUCCESS' };
  }

  if (action === 'DELETED') {
    await clearConnection();
    const all = await listAllDecisions({ maxItems: 500 });
    await Promise.all(
      all
        .filter((d) => d.graph?.ingested === true)
        .map((d) => setGraphState(d.id, { ingested: false }))
    );
    await recordActivity({
      type: 'graph_connection',
      outcome: 'deleted',
      source: 'connector',
      note: 'Teamwork Graph connector deleted; cleared ingested flags',
    });
    timer.done({ action, outcome: 'ok' });
    return { status: 'SUCCESS' };
  }

  timer.done({ action, outcome: 'ignored' });
  return { status: 'SUCCESS' };
}
