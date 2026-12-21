/**
 * @fileoverview Action: `find-prior-attempts`.
 * Searches for Won't Do, Duplicate, Rejected, or reverted work and high-severity incidents.
 */

import { classifyPriorWork } from '../../core/briefing.js';
import { getIssue, getSiteBaseUrl, normalizeJiraIssue, searchJql } from '../../integrations/jira.js';
import { actionError, capActionResult } from '../../utils/actionResult.js';
import { createTimer } from '../../utils/logger.js';

/**
 * @param {any} payload
 */
export async function findPriorAttempts(payload) {
  const args = payload?.inputs && typeof payload.inputs === 'object' ? payload.inputs : payload || {};
  const issueKey = typeof args.issueKey === 'string' ? args.issueKey.trim().toUpperCase() : '';
  const component = typeof args.component === 'string' ? args.component.trim() : '';
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  const projectKey =
    typeof args.projectKey === 'string' ? args.projectKey.trim().toUpperCase() : '';

  const timer = createTimer('action.find_prior_attempts', {
    projectKey: projectKey || issueKey.split('-')[0] || '',
  });

  try {
    const siteUrl = await getSiteBaseUrl().catch(() => '');
    let derivedProject = projectKey;
    let derivedComponent = component;
    let derivedQuery = query;

    if (issueKey) {
      const raw = await getIssue(issueKey, { asUser: true });
      if (!raw) {
        timer.done({ outcome: 'not_found_or_forbidden' });
        return { error: `Issue ${issueKey} not found or inaccessible.` };
      }
      const norm = normalizeJiraIssue(raw, siteUrl);
      derivedProject = derivedProject || norm.projectKey;
      derivedComponent = derivedComponent || norm.components[0] || '';
      derivedQuery = derivedQuery || norm.summary.split(/\s+/).slice(0, 4).join(' ');
    }

    const clauses = [];
    if (derivedProject) {
      clauses.push(`project = ${derivedProject.replace(/[^A-Z0-9_]/gi, '')}`);
    }
    if (derivedComponent) {
      clauses.push(`component = "${derivedComponent.replace(/"/g, '\\"')}"`);
    }
    if (derivedQuery) {
      const safeText = derivedQuery.replace(/["\\]/g, ' ').trim();
      if (safeText) clauses.push(`text ~ "${safeText}"`);
    }

    const jql =
      clauses.length > 0
        ? `${clauses.join(' AND ')} ORDER BY updated DESC`
        : 'resolution is not EMPTY ORDER BY updated DESC';

    const issues = await searchJql(jql, { asUser: true, maxResults: 25 });
    const classified = classifyPriorWork({
      targetIssueKey: issueKey,
      issues,
      siteUrl,
      limit: 5,
    });

    timer.done({
      priorAttempts: classified.priorAttempts.length,
      incidents: classified.incidents.length,
      outcome: 'ok',
    });
    return capActionResult(classified);
  } catch (err) {
    timer.fail(err);
    return actionError(err, 'Provide an accessible issueKey, projectKey, or topic query.');
  }
}
