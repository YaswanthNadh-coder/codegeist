/**
 * @fileoverview Action: `get-work-briefing`.
 * Returns a permission-checked briefing for a Jira issue.
 */

import { buildWorkBriefing } from '../../core/briefing.js';
import { createTimer } from '../../utils/logger.js';

/**
 * @param {any} payload
 */
export async function getWorkBriefing(payload) {
  const args = payload?.inputs && typeof payload.inputs === 'object' ? payload.inputs : payload || {};
  const issueKey = typeof args.issueKey === 'string' ? args.issueKey.trim().toUpperCase() : '';
  const timer = createTimer('action.get_work_briefing', {
    projectKey: issueKey.split('-')[0] || '',
  });

  if (!issueKey) {
    timer.done({ outcome: 'invalid_input' });
    return { error: 'issueKey is required (e.g. PAY-123).' };
  }

  try {
    const briefing = await buildWorkBriefing(issueKey, { limit: 5 });
    if (!briefing) {
      timer.done({ outcome: 'not_found_or_forbidden' });
      return {
        error: `Issue ${issueKey} was not found or you do not have permission to view it.`,
      };
    }
    timer.done({
      decisionsCount: briefing.decisions.length,
      conflictsCount: briefing.conflicts.length,
      outcome: 'ok',
    });
    return briefing;
  } catch (err) {
    timer.fail(err);
    return { error: err instanceof Error ? err.message : 'Failed to build work briefing.' };
  }
}
