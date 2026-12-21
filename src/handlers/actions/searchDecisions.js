/**
 * @fileoverview Action: `search-decisions`.
 * Searches recorded decisions by keyword query with permission filtering.
 */

import { filterViewableDecisions } from '../../core/permissions.js';
import { searchDecisions as searchStoredDecisions } from '../../store/decisions.js';
import { actionError, capActionResult } from '../../utils/actionResult.js';
import { createTimer } from '../../utils/logger.js';

/**
 * @param {any} payload
 */
export async function searchDecisions(payload) {
  const args = payload?.inputs && typeof payload.inputs === 'object' ? payload.inputs : payload || {};
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  const projectKey =
    typeof args.projectKey === 'string' && args.projectKey.trim()
      ? args.projectKey.trim().toUpperCase()
      : undefined;
  const status =
    typeof args.status === 'string' && args.status.trim() ? args.status.trim() : undefined;
  const rawLimit = Number(args.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(20, rawLimit) : 8;

  const timer = createTimer('action.search_decisions', { projectKey: projectKey || '' });

  try {
    const hits = await searchStoredDecisions({ query, projectKey, status, limit: limit * 2 });
    const viewable = await filterViewableDecisions(hits.map((h) => h.decision));
    const viewableIds = new Set(viewable.map((d) => d.id));

    const results = hits
      .filter((h) => viewableIds.has(h.decision.id))
      .slice(0, limit)
      .map(({ decision: d, score, matchedTerms }) => ({
        id: d.id,
        title: d.title,
        summary: d.summary,
        rationale: d.rationale,
        status: d.status,
        decidedAt: d.decidedAt,
        projectKey: d.scope.projectKey,
        url: d.source?.url || '',
        relatedIssueKeys: d.relatedIssueKeys,
        supersededBy: d.supersededBy || null,
        score,
        matchedTerms,
      }));

    timer.done({ count: results.length, outcome: 'ok' });
    return capActionResult({
      query,
      totalReturned: results.length,
      truncated: hits.length > results.length,
      decisions: results,
    });
  } catch (err) {
    timer.fail(err);
    return actionError(err, 'Provide a short keyword query such as "postgres" or "auth0".');
  }
}
