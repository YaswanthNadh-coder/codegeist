/**
 * @fileoverview Forge Resolver for the Jira Global Page ("Decision Ledger").
 */

import { makeResolver } from '@forge/resolver';
import { loadConfig } from '../../core/config.js';
import { findConflicts } from '../../core/conflicts.js';
import { extractDecision, scoreDecisionText } from '../../core/detect.js';
import { isGraphEligible } from '../../core/graphEligibility.js';
import { canUserViewDecision, canUserViewIssue, filterViewableDecisions } from '../../core/permissions.js';
import { loadSampleDecisions } from '../../demo/sampleService.js';
import { getLastSeenBySource, listActivity, recordActivity } from '../../store/activity.js';
import { getChecklistFlags, setChecklistFlag } from '../../store/checklist.js';
import { listConflictRecords, updateConflictStatus } from '../../store/conflicts.js';
import {
  createOrMergeDecision,
  getDecision,
  listAllDecisionsWithMeta,
  listDecisionsByProject,
  markSuperseded,
  searchDecisions,
  updateDecision,
} from '../../store/decisions.js';
import { dismissConflict, listRecentConflictChecks } from '../../store/dismissals.js';
import { getIngestState } from '../../store/ingestState.js';
import { getUserDisplayNames } from '../../integrations/jira.js';
import { displayNameOrFallback } from '../../utils/format.js';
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
    const [config, conflictRecords] = await Promise.all([
      loadConfig(),
      listConflictRecords({ projectKey, status: 'confirmed', limit: 200 }).catch(() => []),
    ]);

    if (query) {
      rawList = (await searchDecisions({ query, projectKey, limit: 150 })).map((r) => r.decision);
    } else {
      const scan = await listAllDecisionsWithMeta({ maxItems: 300 });
      rawList = scan.decisions;
      truncated = scan.truncated;
    }

    const viewableAll = await filterViewableDecisions(rawList);
    const titleById = new Map(viewableAll.map((d) => [d.id, d.title]));
    const projects = [
      ...new Set([
        ...viewableAll.map((d) => d.scope?.projectKey).filter(Boolean),
        ...(config.allowedProjects || []),
      ]),
    ].sort();

    const projectScoped = projectKey
      ? viewableAll.filter((d) => d.scope?.projectKey === projectKey)
      : viewableAll;

    /** @type {Record<string, number>} */
    const statusCounts = { accepted: 0, proposed: 0, superseded: 0, reversed: 0, dismissed: 0 };
    let withRationale = 0;
    let graphSynced = 0;
    let sampleCount = 0;
    for (const d of projectScoped) {
      statusCounts[d.status] = (statusCounts[d.status] || 0) + 1;
      if (d.rationale && d.rationale.trim()) withRationale += 1;
      if (d.graph?.ingested === true) graphSynced += 1;
      if (d.sample === true) sampleCount += 1;
    }

    const conflictsCaught = conflictRecords.length;

    const filteredSlice = (status ? projectScoped.filter((d) => d.status === status) : projectScoped).slice(
      0,
      150
    );

    const allAccountIds = [
      ...new Set(
        filteredSlice.flatMap((d) => (Array.isArray(d.decidedBy) ? d.decidedBy : [])).filter(Boolean)
      ),
    ];
    let nameMap = new Map();
    if (allAccountIds.length > 0) {
      try {
        nameMap = await getUserDisplayNames(allAccountIds);
      } catch {
        nameMap = new Map();
      }
    }

    const filtered = filteredSlice.map((d) => ({
      ...d,
      supersedesTitle: d.supersedes ? titleById.get(d.supersedes) || null : null,
      supersededByTitle: d.supersededBy ? titleById.get(d.supersededBy) || null : null,
      deciderNames: (Array.isArray(d.decidedBy) ? d.decidedBy : []).map((id) =>
        displayNameOrFallback(nameMap.get(id), id)
      ),
    }));

    const impactMetrics = {
      total: projectScoped.length,
      accepted: statusCounts.accepted,
      proposed: statusCounts.proposed,
      superseded: statusCounts.superseded,
      reversed: statusCounts.reversed,
      dismissed: statusCounts.dismissed,
      withRationale,
      graphSynced,
      conflictsCaught,
    };

    timer.done({ count: filtered.length, truncated, outcome: 'ok' });
    return {
      decisions: filtered,
      totalUnfiltered: viewableAll.length,
      projects,
      statusCounts,
      impactMetrics,
      sampleCount,
      allowedProjects: config.allowedProjects || [],
      allowedProjectsCount: config.allowedProjects?.length || 0,
      truncated,
    };
  },

  loadSampleData: async ({ payload }) => {
    return loadSampleDecisions(payload?.projectKey || '');
  },

  acceptDecision: async ({ payload }) => {
    const decisionId = typeof payload?.decisionId === 'string' ? payload.decisionId.trim() : '';
    if (!decisionId) {
      return { error: 'decisionId is required.' };
    }

    const existing = await getDecision(decisionId);
    if (!existing) {
      return { error: 'Decision not found.' };
    }
    if (!(await canUserViewDecision(existing))) {
      return { error: 'You do not have permission to accept this decision.' };
    }

    /** @type {Record<string, any>} */
    const patch = { status: 'accepted' };
    if (typeof payload?.title === 'string' && payload.title.trim()) {
      patch.title = payload.title.trim();
    }
    if (typeof payload?.summary === 'string' && payload.summary.trim()) {
      patch.summary = payload.summary.trim();
    }

    const updated = await updateDecision(decisionId, patch);
    if (!updated) {
      return { error: 'Decision not found.' };
    }

    const config = await loadConfig();
    if (isGraphEligible(updated, config)) {
      await enqueueGraphIngest([updated.id], { operationType: 'NORMAL', force: true });
    }

    await recordActivity({
      type: 'decision_accepted',
      outcome: 'accepted',
      source: updated.source?.issueKey || updated.source?.spaceKey || 'ledger',
      projectKey: updated.scope?.projectKey || '',
      note: updated.title,
    });

    return { updated };
  },

  recordDecision: async ({ payload, context }) => {
    const title = typeof payload?.title === 'string' ? payload.title.trim() : '';
    const summary = typeof payload?.summary === 'string' ? payload.summary.trim() : '';
    const rationale = typeof payload?.rationale === 'string' ? payload.rationale.trim() : '';
    const projectKey =
      typeof payload?.projectKey === 'string' ? payload.projectKey.trim().toUpperCase() : '';
    const status = payload?.status === 'proposed' ? 'proposed' : 'accepted';

    if (!title || !summary) {
      return { error: 'Both title and summary are required.' };
    }

    const { decision, created } = await createOrMergeDecision({
      title,
      summary,
      rationale,
      status,
      decidedBy: context?.accountId ? [context.accountId] : [],
      source: {
        type: 'manual',
        url: '',
      },
      scope: {
        projectKey,
        components: [],
        labels: [],
        keywords: [],
      },
      relatedIssueKeys: [],
      confidence: 1,
      detection: 'manual',
    });

    const config = await loadConfig();
    if (created && isGraphEligible(decision, config)) {
      await enqueueGraphIngest([decision.id], { operationType: 'NORMAL' });
    }

    await recordActivity({
      type: 'decision_recorded',
      outcome: created ? 'created' : 'deduped',
      source: 'ledger',
      projectKey,
      note: decision.title,
    });

    return { decision, created };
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

    await recordActivity({
      type: 'decision_superseded',
      outcome: 'superseded',
      source: oldDec.source?.issueKey || oldDec.source?.spaceKey || 'ledger',
      projectKey: oldDec.scope?.projectKey || '',
      note: `${oldDec.title} -> ${replacement.title}`,
    });

    return { updated, replacement };
  },

  dismissDecision: async ({ payload }) => {
    const decisionId = typeof payload?.decisionId === 'string' ? payload.decisionId.trim() : '';
    const reason = typeof payload?.reason === 'string' ? payload.reason.trim() : '';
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

    /** @type {Record<string, any>} */
    const patch = { status: 'dismissed' };
    if (reason) patch.dismissReason = reason;

    const updated = await updateDecision(decisionId, patch);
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

    await recordActivity({
      type: 'decision_dismissed',
      outcome: 'dismissed',
      source: updated.source?.issueKey || updated.source?.spaceKey || 'ledger',
      projectKey: updated.scope?.projectKey || '',
      note: updated.title,
    });

    return { updated };
  },

  bulkReviewDecisions: async ({ payload }) => {
    const action = payload?.action === 'accept' ? 'accept' : payload?.action === 'dismiss' ? 'dismiss' : '';
    const rawIds = Array.isArray(payload?.decisionIds) ? payload.decisionIds : [];
    const uniqueIds = [...new Set(rawIds.map((id) => String(id || '').trim()).filter(Boolean))];
    const reason = typeof payload?.reason === 'string' ? payload.reason.trim() : '';

    if (!action || uniqueIds.length === 0) {
      return { error: 'Provide decisionIds and action (accept or dismiss).' };
    }

    const truncated = uniqueIds.length > 25;
    const batch = uniqueIds.slice(0, 25);
    const config = await loadConfig();
    const caches = { issueChecks: new Map(), pageChecks: new Map() };
    const updatedIds = [];
    const deniedIds = [];
    const missingIds = [];
    const graphSyncIds = [];

    for (const id of batch) {
      const existing = await getDecision(id);
      if (!existing) {
        missingIds.push(id);
        continue;
      }
      if (!(await canUserViewDecision(existing, caches))) {
        deniedIds.push(id);
        continue;
      }

      const patch =
        action === 'accept'
          ? { status: 'accepted' }
          : { status: 'dismissed', ...(reason ? { dismissReason: reason } : {}) };
      const updated = await updateDecision(id, patch);
      if (updated) {
        updatedIds.push(updated.id);
        if (isGraphEligible(updated, config) || updated.graph?.ingested === true) {
          graphSyncIds.push(updated.id);
        }
      }
    }

    if (graphSyncIds.length > 0) {
      await enqueueGraphIngest(graphSyncIds, { operationType: 'NORMAL', force: true });
    }

    await recordActivity({
      type: `bulk_${action}`,
      outcome: action === 'accept' ? 'accepted' : 'dismissed',
      source: 'review_queue',
      note: `${updatedIds.length} updated, ${deniedIds.length} denied${truncated ? ' (capped at 25)' : ''}`,
    });

    return { updatedIds, deniedIds, missingIds, truncated };
  },

  getLedgerHealth: async () => {
    const [config, ingestState, scanResult, recentActivity, recentConflictChecks, manualFlags, lastSeenBySource] =
      await Promise.all([
        loadConfig(),
        getIngestState(),
        listAllDecisionsWithMeta({ maxItems: 300 }),
        listActivity(20),
        listRecentConflictChecks(15).catch(() => []),
        getChecklistFlags(),
        getLastSeenBySource(),
      ]);

    const conflictRows = recentConflictChecks.filter((c) => c.conflictCount > 0);
    const sampleCount = scanResult.decisions.filter((d) => d.sample === true).length;
    return {
      configSummary: {
        allowedProjects: config.allowedProjects || [],
        allowedSpaces: config.allowedSpaces || [],
        graphIngestion: Boolean(config.graphIngestion),
        confidenceThreshold: config.confidenceThreshold ?? 0.42,
      },
      ingestState,
      totalDecisions: scanResult.decisions.length,
      sampleCount,
      decisionsTruncated: scanResult.truncated,
      recentActivity,
      recentConflictChecks: recentConflictChecks.slice(0, 10),
      activeConflictChecksCount: conflictRows.length,
      lastEventAt: recentActivity[0]?.ts || null,
      lastSeenBySource,
      manualFlags,
    };
  },

  setChecklistFlag: async ({ payload }) => {
    const key = typeof payload?.key === 'string' ? payload.key.trim() : '';
    try {
      const manualFlags = await setChecklistFlag(key, Boolean(payload?.value));
      return { manualFlags };
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Invalid checklist flag.' };
    }
  },

  testDetection: async ({ payload }) => {
    const text = typeof payload?.text === 'string' ? payload.text : '';
    const labelsRaw = typeof payload?.labels === 'string' ? payload.labels : '';
    const labels = labelsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const config = await loadConfig();
    const threshold = config.confidenceThreshold ?? 0.42;
    const scored = scoreDecisionText(text, { labels });
    const extracted = extractDecision(text, { labels });
    const clearsThreshold = Boolean(extracted && extracted.confidence >= threshold);

    return {
      threshold,
      scored,
      extracted,
      clearsThreshold,
    };
  },

  testConflicts: async ({ payload }) => {
    const projectKey =
      typeof payload?.projectKey === 'string' ? payload.projectKey.trim().toUpperCase() : '';
    const summary = typeof payload?.summary === 'string' ? payload.summary.trim() : '';
    const description = typeof payload?.description === 'string' ? payload.description.trim() : '';

    if (!projectKey) {
      return { error: 'Select a Jira project to check conflicts against.' };
    }
    if (!summary && !description) {
      return { error: 'Enter an issue summary or description to test.' };
    }

    const projectDecisions = await listDecisionsByProject(projectKey);
    const viewable = await filterViewableDecisions(projectDecisions);
    const raw = findConflicts({
      issue: {
        key: 'TEST-0',
        projectKey,
        summary,
        description,
        components: [],
        labels: [],
      },
      decisions: viewable,
      threshold: 0.35,
      limit: 5,
    });

    const titleById = new Map(viewable.map((d) => [d.id, d.title]));
    const statusById = new Map(viewable.map((d) => [d.id, d.status]));

    const candidates = raw.map((c) => {
      const terms = (c.matchedTerms || []).map((t) => `'${t}'`).join(', ');
      const cueMatch = String(c.reason || '').match(/reversal cue \(([^)]+)\)/i);
      const explanationParts = [];
      if (terms) explanationParts.push(`Matched ${terms}`);
      if (cueMatch?.[1]) explanationParts.push(`reversal cue '${cueMatch[1]}'`);
      return {
        decisionId: c.decisionId,
        title: titleById.get(c.decisionId) || c.decisionTitle,
        status: statusById.get(c.decisionId) || c.decisionStatus,
        score: c.score,
        reason: c.reason,
        matchedTerms: c.matchedTerms || [],
        explanation:
          explanationParts.length > 0 ? explanationParts.join('; ') : c.reason,
      };
    });

    return {
      projectKey,
      threshold: 0.35,
      checkedDecisions: viewable.length,
      candidates,
    };
  },

  listConflicts: async ({ payload }) => {
    const projectKey =
      typeof payload?.projectKey === 'string' && payload.projectKey.trim()
        ? payload.projectKey.trim().toUpperCase()
        : undefined;
    const status =
      typeof payload?.status === 'string' && payload.status.trim()
        ? payload.status.trim()
        : undefined;

    const records = await listConflictRecords({ projectKey, status, limit: 200 });
    const caches = { issueChecks: new Map(), pageChecks: new Map() };
    const viewable = [];
    for (const rec of records) {
      if (!(await canUserViewIssue(rec.issueKey))) continue;
      const dec = await getDecision(rec.decisionId);
      if (!dec || !(await canUserViewDecision(dec, caches))) continue;
      viewable.push({
        ...rec,
        decisionTitle: dec.title || rec.decisionTitle,
        decisionUrl: dec.source?.url || rec.decisionUrl,
      });
    }

    const openCount = viewable.filter((c) => c.status === 'open').length;
    const confirmedCount = viewable.filter((c) => c.status === 'confirmed').length;
    return {
      conflicts: viewable,
      openCount,
      confirmedCount,
    };
  },

  confirmConflict: async ({ payload }) => {
    const issueKey = typeof payload?.issueKey === 'string' ? payload.issueKey.trim().toUpperCase() : '';
    const decisionId = typeof payload?.decisionId === 'string' ? payload.decisionId.trim() : '';
    if (!issueKey || !decisionId) {
      return { error: 'issueKey and decisionId are required.' };
    }
    if (!(await canUserViewIssue(issueKey))) {
      return { error: `You do not have access to ${issueKey}.` };
    }
    const dec = await getDecision(decisionId);
    if (!dec || !(await canUserViewDecision(dec))) {
      return { error: 'You do not have permission to confirm this conflict.' };
    }
    const related = [...new Set([...(dec.relatedIssueKeys || []), issueKey])];
    await updateDecision(decisionId, { status: 'reversed', relatedIssueKeys: related });
    const conflict = await updateConflictStatus(issueKey, decisionId, 'confirmed');
    const config = await loadConfig();
    if (isGraphEligible(dec, config) || dec.graph?.ingested === true) {
      await enqueueGraphIngest([dec.id], { operationType: 'NORMAL', force: true });
    }
    return { conflict };
  },

  dismissConflict: async ({ payload, context }) => {
    const issueKey = typeof payload?.issueKey === 'string' ? payload.issueKey.trim().toUpperCase() : '';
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
      reason: 'Dismissed in Decision Ledger',
    });
    const conflict = await updateConflictStatus(issueKey, decisionId, 'dismissed');
    return { conflict };
  },
});
