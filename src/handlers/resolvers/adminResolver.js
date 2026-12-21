/**
 * @fileoverview Forge Resolver for the Jira Admin Page ("Precedent settings").
 */

import { getAppContext } from '@forge/api';
import { makeResolver } from '@forge/resolver';
import { loadConfig, saveConfig } from '../../core/config.js';
import { computeRemovalsOnConfigChange, isGraphEligible } from '../../core/graphEligibility.js';
import { buildMcpInfo } from '../../core/mcpInfo.js';
import { listSpaces } from '../../integrations/confluence.js';
import { listProjects } from '../../integrations/jira.js';
import { loadSampleDecisions, removeSampleDecisions } from '../../demo/sampleService.js';
import { listActivity } from '../../store/activity.js';
import { getChecklistFlags, setChecklistFlag } from '../../store/checklist.js';
import { listAllDecisions, listAllDecisionsWithMeta } from '../../store/decisions.js';
import { getIngestState } from '../../store/ingestState.js';
import { createTimer } from '../../utils/logger.js';
import { enqueueGraphIngest } from '../async/enqueueIngest.js';

export const adminResolver = makeResolver({
  getAdminState: async () => {
    const timer = createTimer('resolver.admin.get');
    let spacesStatus = 'ok';
    const [config, ingestState, projects, spaces, scanResult, recentActivity, manualFlags] =
      await Promise.all([
        loadConfig(),
        getIngestState(),
        listProjects({ asUser: true }).catch(() => []),
        listSpaces({ asUser: true }).catch(() => {
          spacesStatus = 'unavailable';
          return [];
        }),
        listAllDecisionsWithMeta({ maxItems: 500 }),
        listActivity(5),
        getChecklistFlags(),
      ]);
    const allDecisions = scanResult.decisions;
    const decisionsTruncated = scanResult.truncated;

    /** @type {Record<string, number>} */
    const decisionCounts = { accepted: 0, proposed: 0, superseded: 0, reversed: 0, dismissed: 0 };
    let eligibleDecisions = 0;
    let sampleCount = 0;
    for (const d of allDecisions) {
      decisionCounts[d.status] = (decisionCounts[d.status] || 0) + 1;
      if (d.sample === true) sampleCount += 1;
      if (isGraphEligible(d, config)) eligibleDecisions += 1;
    }

    timer.done({
      projectsCount: projects.length,
      spacesCount: spaces.length,
      spacesStatus,
      totalDecisions: allDecisions.length,
      eligibleDecisions,
      decisionsTruncated,
      outcome: 'ok',
    });

    return {
      config,
      ingestState,
      projects,
      spaces,
      spacesStatus,
      decisionCounts,
      totalDecisions: allDecisions.length,
      sampleCount,
      eligibleDecisions,
      decisionsTruncated,
      lastEventAt: recentActivity[0]?.ts || null,
      recentActivityCount: recentActivity.length,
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

  loadSampleData: async ({ payload }) => {
    return loadSampleDecisions(payload?.projectKey || '');
  },

  removeSampleData: async () => {
    return removeSampleDecisions();
  },

  getMcpInfo: async () => {
    let runtimeAppId = '';
    try {
      const ctx = getAppContext();
      runtimeAppId = ctx?.appAri ? String(ctx.appAri) : '';
    } catch {
      runtimeAppId = '';
    }
    return buildMcpInfo(runtimeAppId ? { appId: runtimeAppId } : undefined);
  },

  saveAdminConfig: async ({ payload }) => {
    const timer = createTimer('resolver.admin.save');
    const prevConfig = await loadConfig();
    const rawThreshold = Number(payload?.confidenceThreshold ?? 0.42);
    const next = await saveConfig({
      allowedProjects: Array.isArray(payload?.allowedProjects) ? payload.allowedProjects : [],
      allowedSpaces: Array.isArray(payload?.allowedSpaces) ? payload.allowedSpaces : [],
      graphIngestion: Boolean(payload?.graphIngestion),
      autoCommentOnConflict: Boolean(payload?.autoCommentOnConflict),
      confidenceThreshold: Number.isFinite(rawThreshold) ? rawThreshold : 0.42,
    });

    const allDecisions = await listAllDecisions({ maxItems: 500 });
    const removalIds = computeRemovalsOnConfigChange(prevConfig, next, allDecisions);
    if (removalIds.length > 0) {
      await enqueueGraphIngest(removalIds, { operationType: 'NORMAL', force: true });
    }

    timer.done({
      allowedProjects: next.allowedProjects.length,
      removalsQueued: removalIds.length,
      outcome: 'ok',
    });
    return { config: next, removalsQueued: removalIds.length };
  },

  runBackfill: async () => {
    const timer = createTimer('resolver.admin.backfill');
    const [config, ingestState, allDecisions] = await Promise.all([
      loadConfig(),
      getIngestState(),
      listAllDecisions({ maxItems: 500 }),
    ]);

    const eligibleIds = allDecisions
      .filter((d) => isGraphEligible(d, config))
      .map((d) => d.id);

    if (!ingestState.connectionId) {
      timer.done({ outcome: 'no_connection', eligible: eligibleIds.length });
      return {
        queued: 0,
        eligible: eligibleIds.length,
        hasConnection: false,
        message: 'No Teamwork Graph connection is active yet. Connect Precedent Decisions in Atlassian Administration first.',
      };
    }

    const res = await enqueueGraphIngest(eligibleIds, {
      operationType: 'BACKFILL',
      force: true,
    });

    timer.done({ queued: res.queued || 0, eligible: eligibleIds.length, outcome: 'ok' });
    return {
      queued: res.queued || 0,
      eligible: eligibleIds.length,
      hasConnection: true,
    };
  },
});
