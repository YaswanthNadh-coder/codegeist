/**
 * @fileoverview Action: `check-decision-conflicts`.
 * Checks whether a Jira issue or proposed text conflicts with active recorded decisions.
 */

import { findConflicts } from '../../core/conflicts.js';
import { filterViewableDecisions } from '../../core/permissions.js';
import { getIssue, getSiteBaseUrl, normalizeJiraIssue } from '../../integrations/jira.js';
import { listAllDecisions, listDecisionsByProject } from '../../store/decisions.js';
import { listDismissalsForIssue } from '../../store/dismissals.js';
import { actionError, capActionResult } from '../../utils/actionResult.js';
import { createTimer } from '../../utils/logger.js';

/**
 * @param {any} payload
 */
export async function checkDecisionConflicts(payload) {
  const args = payload?.inputs && typeof payload.inputs === 'object' ? payload.inputs : payload || {};
  const issueKey = typeof args.issueKey === 'string' ? args.issueKey.trim().toUpperCase() : '';
  const text = typeof args.text === 'string' ? args.text.trim() : '';
  const explicitProject =
    typeof args.projectKey === 'string' ? args.projectKey.trim().toUpperCase() : '';

  const timer = createTimer('action.check_conflicts', {
    projectKey: explicitProject || issueKey.split('-')[0] || '',
  });

  if (!issueKey && !text) {
    timer.done({ outcome: 'invalid_input' });
    return { error: 'Provide either issueKey or text to check for possible conflicts.' };
  }

  try {
    let issue;
    if (issueKey) {
      const siteUrl = await getSiteBaseUrl().catch(() => '');
      const raw = await getIssue(issueKey, { asUser: true });
      if (!raw) {
        timer.done({ outcome: 'not_found_or_forbidden' });
        return { error: `Issue ${issueKey} was not found or is not accessible.` };
      }
      issue = normalizeJiraIssue(raw, siteUrl);
      if (text) {
        issue.description = `${issue.description}\n${text}`.trim();
      }
    } else {
      issue = {
        key: 'PROPOSED-0',
        projectKey: explicitProject,
        summary: text.slice(0, 180),
        description: text,
        components: [],
        labels: [],
      };
    }

    const projectKey = issue.projectKey || explicitProject;
    const [rawDecisions, dismissals] = await Promise.all([
      projectKey ? listDecisionsByProject(projectKey) : listAllDecisions({ maxItems: 300 }),
      issueKey ? listDismissalsForIssue(issueKey) : Promise.resolve([]),
    ]);

    const viewable = await filterViewableDecisions(rawDecisions);
    const conflicts = findConflicts({ issue, decisions: viewable, dismissals, limit: 5 });

    timer.done({ conflictCount: conflicts.length, outcome: 'ok' });
    return capActionResult({
      issueKey: issueKey || null,
      projectKey: projectKey || null,
      note: 'Candidates are labeled as possible conflicts and should be confirmed by a human.',
      conflicts,
    });
  } catch (err) {
    timer.fail(err);
    return actionError(err, 'Provide an accessible issueKey or free-form proposed text.');
  }
}
