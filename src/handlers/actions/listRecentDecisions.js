/**
 * @fileoverview Action: `list-recent-decisions`.
 * Lists recent decisions in a project or workspace, filtered by caller permissions.
 */

import { filterViewableDecisions } from '../../core/permissions.js';
import { listAllDecisions, listDecisionsByProject } from '../../store/decisions.js';
import { actionError, capActionResult } from '../../utils/actionResult.js';
import { createTimer } from '../../utils/logger.js';
import { isWithinDays } from '../../utils/time.js';

/**
 * @param {any} payload
 */
export async function listRecentDecisions(payload) {
  const args = payload?.inputs && typeof payload.inputs === 'object' ? payload.inputs : payload || {};
  const projectKey =
    typeof args.projectKey === 'string' && args.projectKey.trim()
      ? args.projectKey.trim().toUpperCase()
      : '';
  const rawDays = Number(args.days);
  const days = Number.isFinite(rawDays) && rawDays > 0 ? rawDays : 90;
  const rawLimit = Number(args.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(25, rawLimit) : 10;

  const timer = createTimer('action.list_recent', { projectKey });

  try {
    const pool = projectKey
      ? await listDecisionsByProject(projectKey)
      : await listAllDecisions({ maxItems: 300 });

    const recent = pool.filter((d) => isWithinDays(d.decidedAt, days));
    const viewable = await filterViewableDecisions(recent.slice(0, limit * 2));
    const items = viewable.slice(0, limit).map((d) => ({
      id: d.id,
      title: d.title,
      summary: d.summary,
      status: d.status,
      decidedAt: d.decidedAt,
      projectKey: d.scope.projectKey,
      url: d.source?.url || '',
    }));

    timer.done({ count: items.length, outcome: 'ok' });
    return capActionResult({
      projectKey: projectKey || null,
      days,
      truncated: viewable.length > items.length,
      decisions: items,
    });
  } catch (err) {
    timer.fail(err);
    return actionError(err, 'Pass optional projectKey (e.g. PAY), days, and limit.');
  }
}
