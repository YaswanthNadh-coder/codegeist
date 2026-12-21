/**
 * @fileoverview Forge Resolver for the Jira Issue Panel (`precedent-issue-panel`).
 */

import { makeResolver } from '@forge/resolver';
import { buildWorkBriefing } from '../../core/briefing.js';
import { loadConfig } from '../../core/config.js';
import { findConflicts } from '../../core/conflicts.js';
import { isGraphEligible } from '../../core/graphEligibility.js';
import {
  canUserViewDecision,
  canUserViewIssue,
  filterViewableDecisions,
  isProjectAllowed,
} from '../../core/permissions.js';
import { buildTokens, similarity } from '../../core/similarity.js';
import { getIssue, getSiteBaseUrl, normalizeJiraIssue } from '../../integrations/jira.js';
import { recordActivity } from '../../store/activity.js';
import { updateConflictStatus } from '../../store/conflicts.js';
import {
  createOrMergeDecision,
  getDecision,
  listDecisionsByIssue,
  listDecisionsByProject,
  updateDecision,
} from '../../store/decisions.js';
import { dismissConflict, listDismissalsForIssue } from '../../store/dismissals.js';
import { createTimer } from '../../utils/logger.js';
import { enqueueGraphIngest } from '../async/enqueueIngest.js';

/**
 * Resolves `issueKey` from payload or Forge UI extension context.
 *
 * @param {any} payload
 * @param {any} context
 * @returns {string}
 */
function resolveIssueKey(payload, context) {
  const key = payload?.issueKey || context?.extension?.issue?.key || '';
  return String(key).trim().toUpperCase();
}

export const issuePanelResolver = makeResolver({
  getPanelData: async ({ payload, context }) => {
    const issueKey = resolveIssueKey(payload, context);
    const timer = createTimer('resolver.issue_panel.get', {
      projectKey: issueKey.split('-')[0] || '',
    });

    if (!issueKey) {
      return { error: 'Missing issueKey in context.' };
    }

    const [siteUrl, rawIssue, config, dismissals] = await Promise.all([
      getSiteBaseUrl().catch(() => ''),
      getIssue(issueKey, { asUser: true }),
      loadConfig(),
      listDismissalsForIssue(issueKey),
    ]);

    if (!rawIssue) {
      timer.done({ outcome: 'forbidden_or_missing' });
      return { error: `Unable to load ${issueKey} with your permissions.` };
    }

    const issue = normalizeJiraIssue(rawIssue, siteUrl);
    const projectAllowed = isProjectAllowed(issue.projectKey, config);

    const [projectDecisions, directDecisions] = await Promise.all([
      listDecisionsByProject(issue.projectKey),
      listDecisionsByIssue(issue.key),
    ]);

    const mergedMap = new Map();
    for (const d of [...directDecisions, ...projectDecisions]) {
      mergedMap.set(d.id, d);
    }
    const viewable = await filterViewableDecisions([...mergedMap.values()]);

    const conflicts = findConflicts({ issue, decisions: viewable, dismissals, limit: 3 });

    const issueTokens = buildTokens(
      `${issue.summary} ${issue.description}`,
      [...issue.components, ...issue.labels],
      50
    );

    const decisions = viewable
      .map((d) => {
        const direct = d.relatedIssueKeys.includes(issue.key) || d.source?.issueKey === issue.key;
        const { score } = similarity(issueTokens, d.tokens || []);
        return { d, relevance: direct ? 1 : score };
      })
      .filter((x) => x.relevance >= 0.08 || viewable.length <= 6)
      .sort((a, b) => b.relevance - a.relevance)
      .slice(0, 8)
      .map(({ d }) => d);

    timer.done({
      conflicts: conflicts.length,
      decisions: decisions.length,
      outcome: 'ok',
    });

    return {
      issueKey: issue.key,
      projectKey: issue.projectKey,
      projectAllowed,
      conflicts,
      decisions,
    };
  },

  recordDecision: async ({ payload, context }) => {
    const issueKey = resolveIssueKey(payload, context);
    const title = typeof payload?.title === 'string' ? payload.title.trim() : '';
    const summary = typeof payload?.summary === 'string' ? payload.summary.trim() : '';
    const rationale = typeof payload?.rationale === 'string' ? payload.rationale.trim() : '';
    const status = payload?.status === 'proposed' ? 'proposed' : 'accepted';

    if (!issueKey || !title || !summary) {
      return { error: 'Title and summary are required.' };
    }

    const [siteUrl, rawIssue, config] = await Promise.all([
      getSiteBaseUrl().catch(() => ''),
      getIssue(issueKey, { asUser: true }),
      loadConfig(),
    ]);

    if (!rawIssue) {
      return { error: `You do not have access to ${issueKey}.` };
    }

    const issue = normalizeJiraIssue(rawIssue, siteUrl);
    const { decision, created } = await createOrMergeDecision({
      title,
      summary,
      rationale,
      status,
      decidedBy: context?.accountId ? [context.accountId] : [],
      source: {
        type: 'manual',
        issueKey: issue.key,
        url: issue.url,
      },
      scope: {
        projectKey: issue.projectKey,
        components: issue.components,
        labels: issue.labels,
        keywords: [],
      },
      relatedIssueKeys: [issue.key],
      confidence: 1,
      detection: 'manual',
    });

    if (created && isGraphEligible(decision, config)) {
      await enqueueGraphIngest([decision.id], { operationType: 'NORMAL' });
    }

    await recordActivity({
      type: 'decision_recorded',
      outcome: created ? 'created' : 'deduped',
      source: issue.key,
      projectKey: issue.projectKey,
      note: decision.title,
    });

    return { decision, created };
  },

  acceptDecision: async ({ payload, context }) => {
    const issueKey = resolveIssueKey(payload, context);
    const decisionId = typeof payload?.decisionId === 'string' ? payload.decisionId.trim() : '';
    if (!decisionId) {
      return { error: 'decisionId is required.' };
    }
    if (issueKey && !(await canUserViewIssue(issueKey))) {
      return { error: `You do not have access to ${issueKey}.` };
    }

    const decision = await getDecision(decisionId);
    if (!decision) {
      return { error: 'Decision not found.' };
    }
    if (!(await canUserViewDecision(decision))) {
      return { error: 'You do not have permission to accept this decision.' };
    }

    const updated = await updateDecision(decisionId, { status: 'accepted' });
    const config = await loadConfig();
    if (updated && isGraphEligible(updated, config)) {
      await enqueueGraphIngest([updated.id], { operationType: 'NORMAL', force: true });
    }

    await recordActivity({
      type: 'decision_accepted',
      outcome: 'accepted',
      source: issueKey || decision.source?.issueKey || 'panel',
      projectKey: decision.scope?.projectKey || '',
      note: decision.title,
    });

    return { updated };
  },

  confirmConflict: async ({ payload, context }) => {
    const issueKey = resolveIssueKey(payload, context);
    const decisionId = typeof payload?.decisionId === 'string' ? payload.decisionId.trim() : '';
    if (!issueKey || !decisionId) {
      return { error: 'issueKey and decisionId are required.' };
    }

    if (!(await canUserViewIssue(issueKey))) {
      return { error: `You do not have access to ${issueKey}.` };
    }

    const decision = await getDecision(decisionId);
    if (!decision) {
      return { error: 'Decision not found.' };
    }
    if (!(await canUserViewDecision(decision))) {
      return { error: 'You do not have permission to update this decision.' };
    }

    const related = [...new Set([...(decision.relatedIssueKeys || []), issueKey])];
    const updated = await updateDecision(decisionId, {
      status: 'reversed',
      relatedIssueKeys: related,
    });
    await updateConflictStatus(issueKey, decisionId, 'confirmed');

    const config = await loadConfig();
    if (updated && (isGraphEligible(updated, config) || updated.graph?.ingested === true)) {
      await enqueueGraphIngest([updated.id], {
        operationType: 'NORMAL',
        force: updated.graph?.ingested === true,
      });
    }

    return { updated };
  },

  dismissConflict: async ({ payload, context }) => {
    const issueKey = resolveIssueKey(payload, context);
    const decisionId = typeof payload?.decisionId === 'string' ? payload.decisionId.trim() : '';
    if (!issueKey || !decisionId) {
      return { error: 'issueKey and decisionId are required.' };
    }

    if (!(await canUserViewIssue(issueKey))) {
      return { error: `You do not have access to ${issueKey}.` };
    }

    await dismissConflict({
      issueKey,
      decisionId,
      dismissedBy: context?.accountId || '',
      reason: typeof payload?.reason === 'string' ? payload.reason : 'Dismissed in issue panel',
    });
    await updateConflictStatus(issueKey, decisionId, 'dismissed');
    return { dismissed: true, issueKey, decisionId };
  },

  getBriefing: async ({ payload, context }) => {
    const issueKey = resolveIssueKey(payload, context);
    if (!issueKey) {
      return { error: 'issueKey is required.' };
    }
    const briefing = await buildWorkBriefing(issueKey, { limit: 5 });
    if (!briefing) {
      return { error: `Unable to load briefing for ${issueKey}.` };
    }
    return { briefing };
  },
});
