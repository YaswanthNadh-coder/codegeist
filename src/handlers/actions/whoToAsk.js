/**
 * @fileoverview Action: `who-to-ask`.
 * Recommends knowledgeable people based on decision authors, issue activity, and component history.
 */

import { enrichWhoToAskDisplayNames, rankWhoToAsk } from '../../core/briefing.js';
import { filterViewableDecisions } from '../../core/permissions.js';
import { getIssue, getIssueComments, normalizeJiraIssue, searchJql } from '../../integrations/jira.js';
import { listDecisionsByProject, searchDecisions } from '../../store/decisions.js';
import { actionError, capActionResult } from '../../utils/actionResult.js';
import { createTimer } from '../../utils/logger.js';

/**
 * @param {any} payload
 */
export async function whoToAsk(payload) {
  const args = payload?.inputs && typeof payload.inputs === 'object' ? payload.inputs : payload || {};
  const issueKey = typeof args.issueKey === 'string' ? args.issueKey.trim().toUpperCase() : '';
  const component = typeof args.component === 'string' ? args.component.trim() : '';
  const topic = typeof args.topic === 'string' ? args.topic.trim() : '';

  const timer = createTimer('action.who_to_ask', {
    projectKey: issueKey.split('-')[0] || '',
  });

  try {
    let projectKey = '';
    let comments = [];
    let derivedComponent = component;

    if (issueKey) {
      const raw = await getIssue(issueKey, { asUser: true });
      if (!raw) {
        timer.done({ outcome: 'not_found_or_forbidden' });
        return { error: `Issue ${issueKey} not found or inaccessible.` };
      }
      const norm = normalizeJiraIssue(raw);
      projectKey = norm.projectKey;
      derivedComponent = derivedComponent || norm.components[0] || '';
      comments = await getIssueComments(issueKey, { asUser: true, maxResults: 30 });
    }

    const searchQuery = [topic, derivedComponent].filter(Boolean).join(' ');
    const decisionPool = searchQuery
      ? (await searchDecisions({ query: searchQuery, projectKey: projectKey || undefined, limit: 15 })).map(
          (r) => r.decision
        )
      : projectKey
        ? await listDecisionsByProject(projectKey)
        : [];

    const viewableDecisions = await filterViewableDecisions(decisionPool);

    let relatedIssues = [];
    if (projectKey || derivedComponent) {
      const clauses = [];
      if (projectKey) clauses.push(`project = ${projectKey.replace(/[^A-Z0-9_]/gi, '')}`);
      if (derivedComponent) {
        clauses.push(`component = "${derivedComponent.replace(/"/g, '\\"')}"`);
      }
      relatedIssues = await searchJql(`${clauses.join(' AND ')} ORDER BY updated DESC`, {
        asUser: true,
        maxResults: 15,
      });
    }

    const ranked = rankWhoToAsk({
      decisions: viewableDecisions,
      comments,
      relatedIssues,
      limit: 5,
    });
    const people = await enrichWhoToAskDisplayNames(ranked);

    timer.done({ count: people.length, outcome: 'ok' });
    return capActionResult({ whoToAsk: people });
  } catch (err) {
    timer.fail(err);
    return actionError(err, 'Provide issueKey, component, or topic keywords.');
  }
}
