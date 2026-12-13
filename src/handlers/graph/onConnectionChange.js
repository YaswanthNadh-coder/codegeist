/**
 * @fileoverview Teamwork Graph connector lifecycle handler (`CREATED`, `UPDATED`, `DELETED`).
 */

import { loadConfig } from '../../core/config.js';
import { isProjectAllowed, isSpaceAllowed } from '../../core/permissions.js';
import { listAllDecisions } from '../../store/decisions.js';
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
        .filter(
          (d) =>
            (d.scope?.projectKey && isProjectAllowed(d.scope.projectKey, config)) ||
            (d.source?.spaceKey && isSpaceAllowed(d.source.spaceKey, config))
        )
        .map((d) => d.id);

      if (allowListedIds.length > 0 && config.graphIngestion) {
        await enqueueGraphIngest(allowListedIds, { operationType: 'BACKFILL' });
      }
      logEvent('graph.connection_created', {
        backfillCount: allowListedIds.length,
        outcome: 'ok',
      });
    }
    timer.done({ action, outcome: 'ok' });
    return { status: 'SUCCESS' };
  }

  if (action === 'DELETED') {
    await clearConnection();
    timer.done({ action, outcome: 'ok' });
    return { status: 'SUCCESS' };
  }

  timer.done({ action, outcome: 'ignored' });
  return { status: 'SUCCESS' };
}
