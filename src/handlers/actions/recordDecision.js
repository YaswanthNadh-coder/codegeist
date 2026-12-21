/**
 * @fileoverview Action: `record-decision`.
 * Stores a decision extracted by an AI agent (Rovo or external MCP client) or user.
 */

import { loadConfig } from '../../core/config.js';
import { isGraphEligible } from '../../core/graphEligibility.js';
import { getPage, getSpace } from '../../integrations/confluence.js';
import { getIssue, getSiteBaseUrl, normalizeJiraIssue } from '../../integrations/jira.js';
import { createOrMergeDecision } from '../../store/decisions.js';
import { actionError, capActionResult } from '../../utils/actionResult.js';
import { createTimer } from '../../utils/logger.js';
import { enqueueGraphIngest } from '../async/enqueueIngest.js';

function isMcpInvocation(payload, context) {
  const markers = [
    payload?.context?.moduleType,
    context?.moduleType,
    payload?.extension?.type,
    context?.extension?.type,
    payload?.source,
  ];
  return markers.some((m) => typeof m === 'string' && m.toLowerCase().includes('mcp'));
}

/**
 * @param {any} payload
 * @param {any} context
 */
export async function recordDecision(payload, context) {
  const args = payload?.inputs && typeof payload.inputs === 'object' ? payload.inputs : payload || {};
  const title = typeof args.title === 'string' ? args.title.trim() : '';
  const summary = typeof args.summary === 'string' ? args.summary.trim() : '';
  const rationale = typeof args.rationale === 'string' ? args.rationale.trim() : '';
  const issueKey = typeof args.issueKey === 'string' ? args.issueKey.trim().toUpperCase() : '';
  const pageId = typeof args.pageId === 'string' ? args.pageId.trim() : '';
  const explicitProject =
    typeof args.projectKey === 'string' ? args.projectKey.trim().toUpperCase() : '';
  const isMcp = isMcpInvocation(payload, context);
  const status = !isMcp && args.confirmed === true ? 'accepted' : 'proposed';

  const timer = createTimer('action.record_decision', {
    projectKey: explicitProject || issueKey.split('-')[0] || '',
  });

  if (!title || !summary) {
    timer.done({ outcome: 'invalid_input' });
    return actionError(
      'Both title and summary are required to record a decision.',
      'Provide title (<=120 chars) and summary (<=500 chars).'
    );
  }

  try {
    const siteUrl = await getSiteBaseUrl().catch(() => '');
    let projectKey = explicitProject || (issueKey ? issueKey.split('-')[0] : '');
    let components = [];
    let labels = [];
    let url = '';
    let sourceType = 'agent';
    let spaceKey = '';

    if (issueKey) {
      const rawIssue = await getIssue(issueKey, { asUser: true });
      if (!rawIssue) {
        timer.done({ outcome: 'not_found_or_forbidden' });
        return { error: `Issue ${issueKey} was not found or you lack permission to view it.` };
      }
      const norm = normalizeJiraIssue(rawIssue, siteUrl);
      projectKey = norm.projectKey || projectKey;
      components = norm.components;
      labels = norm.labels;
      url = norm.url;
    } else if (pageId) {
      const page = await getPage(pageId, { asUser: true });
      if (!page) {
        timer.done({ outcome: 'page_forbidden' });
        return { error: `Page ${pageId} was not found or you lack permission to view it.` };
      }
      const space = page.spaceId ? await getSpace(page.spaceId, { asUser: true }) : null;
      spaceKey = space?.key || '';
      projectKey = projectKey || spaceKey.toUpperCase();
      url = siteUrl && page.webUrl ? `${siteUrl}${page.webUrl}` : page.webUrl;
    }

    const rawDeciders = args.decidedByAccountIds;
    const decidedBy = Array.isArray(rawDeciders)
      ? rawDeciders
      : typeof rawDeciders === 'string'
        ? rawDeciders.split(',').map((s) => s.trim()).filter(Boolean)
        : context?.accountId
          ? [context.accountId]
          : [];

    const { decision, created } = await createOrMergeDecision({
      title,
      summary,
      rationale,
      status,
      decidedBy,
      source: {
        type: sourceType,
        ...(issueKey ? { issueKey } : {}),
        ...(pageId ? { pageId } : {}),
        ...(spaceKey ? { spaceKey: spaceKey.toUpperCase() } : {}),
        url,
      },
      scope: {
        projectKey,
        components,
        labels,
        keywords: [],
      },
      relatedIssueKeys: issueKey ? [issueKey] : [],
      confidence: 1,
      detection: 'agent',
    });

    const config = await loadConfig();
    if (created && isGraphEligible(decision, config)) {
      await enqueueGraphIngest([decision.id], { operationType: 'NORMAL' });
    }

    timer.done({ decisionId: decision.id, created, status: decision.status, outcome: 'ok' });
    return capActionResult({
      id: decision.id,
      title: decision.title,
      status: decision.status,
      reviewRequired: decision.status === 'proposed',
      created,
      url: decision.source.url || '',
    });
  } catch (err) {
    timer.fail(err);
    return actionError(err, 'Verify issueKey/pageId access and retry with title and summary.');
  }
}
