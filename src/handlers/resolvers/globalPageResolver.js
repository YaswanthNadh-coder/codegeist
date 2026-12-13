/**
 * @fileoverview Forge Resolver for the Jira Global Page ("Decision Ledger").
 */

import Resolver from '@forge/resolver';
import { loadConfig } from '../../core/config.js';
import { isGraphEligible } from '../../core/graphEligibility.js';
import { filterViewableDecisions } from '../../core/permissions.js';
import {
  createOrMergeDecision,
  getDecision,
  listAllDecisions,
  markSuperseded,
  searchDecisions,
  updateDecision,
} from '../../store/decisions.js';
import { createTimer } from '../../utils/logger.js';
import { enqueueGraphIngest } from '../async/enqueueIngest.js';

const resolver = new Resolver();

resolver.define('listDecisions', async ({ payload }) => {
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

  const rawList = query
    ? (await searchDecisions({ query, projectKey, status, limit: 100 })).map((r) => r.decision)
    : await listAllDecisions({ maxItems: 300 });

  const filtered = rawList.filter((d) => {
    if (projectKey && d.scope?.projectKey !== projectKey) return false;
    if (status && d.status !== status) return false;
    return true;
  });

  const viewable = await filterViewableDecisions(filtered);
  const projects = [...new Set(viewable.map((d) => d.scope?.projectKey).filter(Boolean))].sort();

  /** @type {Record<string, number>} */
  const statusCounts = { accepted: 0, proposed: 0, superseded: 0, reversed: 0, dismissed: 0 };
  for (const d of viewable) {
    statusCounts[d.status] = (statusCounts[d.status] || 0) + 1;
  }

  timer.done({ count: viewable.length, outcome: 'ok' });
  return {
    decisions: viewable.slice(0, 100),
    projects,
    statusCounts,
  };
});

resolver.define('supersedeDecision', async ({ payload, context }) => {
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

  const { decision: replacement } = await createOrMergeDecision({
    title: newTitle,
    summary: reason || `Supersedes "${oldDec.title}"`,
    rationale: reason,
    status: 'accepted',
    decidedBy: context?.accountId ? [context.accountId] : [],
    source: {
      type: 'manual',
      ...(oldDec.source?.issueKey ? { issueKey: oldDec.source.issueKey } : {}),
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
});

resolver.define('dismissDecision', async ({ payload }) => {
  const decisionId = typeof payload?.decisionId === 'string' ? payload.decisionId.trim() : '';
  if (!decisionId) {
    return { error: 'decisionId is required.' };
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
});

export const globalPageResolver = resolver.getDefinitions();
