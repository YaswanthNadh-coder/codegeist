/**
 * @fileoverview Forge Resolver for the Jira Admin Page ("Precedent settings").
 */

import Resolver from '@forge/resolver';
import { loadConfig, saveConfig } from '../../core/config.js';
import { isProjectAllowed, isSpaceAllowed } from '../../core/permissions.js';
import { listSpaces } from '../../integrations/confluence.js';
import { listProjects } from '../../integrations/jira.js';
import { listAllDecisions } from '../../store/decisions.js';
import { getIngestState } from '../../store/ingestState.js';
import { createTimer } from '../../utils/logger.js';
import { enqueueGraphIngest } from '../async/enqueueIngest.js';

const resolver = new Resolver();

resolver.define('getAdminState', async () => {
  const timer = createTimer('resolver.admin.get');
  const [config, ingestState, projects, spaces, allDecisions] = await Promise.all([
    loadConfig(),
    getIngestState(),
    listProjects({ asUser: true }).catch(() => []),
    listSpaces({ asUser: true }).catch(() => []),
    listAllDecisions({ maxItems: 500 }),
  ]);

  /** @type {Record<string, number>} */
  const decisionCounts = { accepted: 0, proposed: 0, superseded: 0, reversed: 0, dismissed: 0 };
  for (const d of allDecisions) {
    decisionCounts[d.status] = (decisionCounts[d.status] || 0) + 1;
  }

  timer.done({
    projectsCount: projects.length,
    spacesCount: spaces.length,
    totalDecisions: allDecisions.length,
    outcome: 'ok',
  });

  return {
    config,
    ingestState,
    projects,
    spaces,
    decisionCounts,
    totalDecisions: allDecisions.length,
  };
});

resolver.define('saveAdminConfig', async ({ payload }) => {
  const timer = createTimer('resolver.admin.save');
  const next = await saveConfig({
    allowedProjects: Array.isArray(payload?.allowedProjects) ? payload.allowedProjects : [],
    allowedSpaces: Array.isArray(payload?.allowedSpaces) ? payload.allowedSpaces : [],
    graphIngestion: Boolean(payload?.graphIngestion),
    autoCommentOnConflict: Boolean(payload?.autoCommentOnConflict),
    confidenceThreshold: Number(payload?.confidenceThreshold ?? 0.42),
  });
  timer.done({ allowedProjects: next.allowedProjects.length, outcome: 'ok' });
  return { config: next };
});

resolver.define('runBackfill', async () => {
  const timer = createTimer('resolver.admin.backfill');
  const [config, ingestState, allDecisions] = await Promise.all([
    loadConfig(),
    getIngestState(),
    listAllDecisions({ maxItems: 500 }),
  ]);

  const eligibleIds = allDecisions
    .filter(
      (d) =>
        (d.scope?.projectKey && isProjectAllowed(d.scope.projectKey, config)) ||
        (d.source?.spaceKey && isSpaceAllowed(d.source.spaceKey, config))
    )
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
});

export const adminResolver = resolver.getDefinitions();
