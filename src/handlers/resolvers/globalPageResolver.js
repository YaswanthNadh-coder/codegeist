/**
 * @fileoverview Forge Resolver for the Jira Global Page ("Decision Ledger").
 */

import { makeResolver } from '@forge/resolver';
import { loadConfig } from '../../core/config.js';
import { isGraphEligible } from '../../core/graphEligibility.js';
import { canUserViewDecision, filterViewableDecisions } from '../../core/permissions.js';
import {
  createOrMergeDecision,
  getDecision,
  listAllDecisionsWithMeta,
  markSuperseded,
  searchDecisions,
  updateDecision,
} from '../../store/decisions.js';
import { createTimer } from '../../utils/logger.js';
import { enqueueGraphIngest } from '../async/enqueueIngest.js';

export const globalPageResolver = makeResolver({
  listDecisions: async ({ payload }) => {
    const timer = createTimer('resolver.global_page.list');
    const projectKey =
      typeof payload?.projectKey === 'string' && payload.projectKey.trim()
        ? payload.projectKey.trim().toUpperCase()
        : undefined;
    const status =
      typeof payload?.status === 'string' && payload.status.trim()
        ? payload.status.trim()
        : undefined;
    const query = typeof payload?.query === 'string' ? payload.query.trim() : '';

    let rawList = [];
    let truncated = false;
    if (query) {
      rawList = (await searchDecisions({ query, projectKey, limit: 150 })).map((r) => r.decision);
    } else {
      const scan = await listAllDecisionsWithMeta({ maxItems: 300 });
      rawList = scan.decisions;
      truncated = scan.truncated;
    }

    const viewableAll = await filterViewableDecisions(rawList);
    const projects = [...new Set(viewableAll.map((d) => d.scope?.projectKey).filter(Boolean))].sort();

    const projectScoped = projectKey
      ? viewableAll.filter((d) => d.scope?.projectKey === projectKey)
      : viewableAll;

    /** @type {Record<string, number>} */
    const statusCounts = { accepted: 0, proposed: 0, superseded: 0, reversed: 0, dismissed: 0 };
    for (const d of projectScoped) {
      statusCounts[d.status] = (statusCounts[d.status] || 0) + 1;
    }

    const filtered = status ? projectScoped.filter((d) => d.status === status) : projectScoped;

    timer.done({ count: filtered.length, truncated, outcome: 'ok' });
    return {
      decisions: filtered.slice(0, 150),
      totalUnfiltered: viewableAll.length,
      projects,
      statusCounts,
      truncated,
    };
  },

  supersedeDecision: async ({ payload, context }) => {
    const decisionId = typeof payload?.decisionId === 'string' ? payload.decisionId.trim() : '';
    const newTitle = typeof payload?.newTitle === 'string' ? payload.newTitle.trim() : '';
    const reason = typeof payload?.reason === 'string' ? payload.reason.trim() : '';

    if (!decisionId || !newTitle) {
      return { error: 'decisionId and newTitle are required.' };
    }

    const oldDec = await getDecision(decisionId);
    if (!oldDec) {
      return { error: 'Decision not found.' };
    }

    if (!(await canUserViewDecision(oldDec))) {
      return { error: 'You do not have permission to supersede this decision.' };
    }

    const { decision: replacement } = await createOrMergeDecision({
      title: newTitle,
      summary: reason || `Supersedes "${oldDec.title}"`,
      rationale: reason,
      status: 'accepted',
      decidedBy: context?.accountId ? [context.accountId] : [],
      source: {
        type: 'manual',
        ...(oldDec.source?.issueKey ? { issueKey: oldDec.source.issueKey } : {}),
        ...(oldDec.source?.pageId ? { pageId: oldDec.source.pageId } : {}),
        ...(oldDec.source?.spaceKey ? { spaceKey: oldDec.source.spaceKey } : {}),
        url: oldDec.source?.url || '',
      },
      scope: oldDec.scope,
      relatedIssueKeys: oldDec.relatedIssueKeys,
      supersedes: oldDec.id,
      confidence: 1,
      detection: 'manual',
    });

    const updated = await markSuperseded({ decisionId: oldDec.id, newDecisionId: replacement.id });

    const config = await loadConfig();
    const idsToSync = [oldDec, replacement]
      .filter((d) => isGraphEligible(d, config) || d?.graph?.ingested === true)
      .map((d) => d.id);
    if (idsToSync.length > 0) {
      await enqueueGraphIngest(idsToSync, {
        operationType: 'NORMAL',
        force: oldDec.graph?.ingested === true,
      });
    }

    return { updated, replacement };
  },

  dismissDecision: async ({ payload }) => {
    const decisionId = typeof payload?.decisionId === 'string' ? payload.decisionId.trim() : '';
    if (!decisionId) {
      return { error: 'decisionId is required.' };
    }

    const existing = await getDecision(decisionId);
    if (!existing) {
      return { error: 'Decision not found.' };
    }
    if (!(await canUserViewDecision(existing))) {
      return { error: 'You do not have permission to dismiss this decision.' };
    }

    const updated = await updateDecision(decisionId, { status: 'dismissed' });
    if (!updated) {
      return { error: 'Decision not found.' };
    }
    const config = await loadConfig();
    if (isGraphEligible(updated, config) || updated.graph?.ingested === true) {
      await enqueueGraphIngest([updated.id], {
        operationType: 'NORMAL',
        force: updated.graph?.ingested === true,
      });
    }
    return { updated };
  },
});
