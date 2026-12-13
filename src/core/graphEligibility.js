/**
 * @fileoverview Determines which decisions are eligible for Teamwork Graph ingestion.
 * Only reviewed/confirmed statuses (`accepted`, `superseded`, `reversed`) in allow-listed
 * projects or spaces are eligible when graph ingestion is enabled.
 */

import { isProjectAllowed, isSpaceAllowed } from './permissions.js';

/**
 * Decision statuses allowed into the workspace-wide Teamwork Graph.
 * Unreviewed `proposed` heuristics and `dismissed` decisions are excluded.
 */
export const GRAPH_STATUSES = new Set(['accepted', 'superseded', 'reversed']);

/**
 * @param {import('./decisionModel.js').Decision | null | undefined} decision
 * @param {import('./config.js').PrecedentConfig | null | undefined} config
 * @returns {boolean}
 */
export function isGraphEligible(decision, config) {
  if (!decision || !config?.graphIngestion) return false;
  if (!GRAPH_STATUSES.has(decision.status)) return false;

  const projectOk = Boolean(
    decision.scope?.projectKey && isProjectAllowed(decision.scope.projectKey, config)
  );
  const spaceOk = Boolean(
    decision.source?.spaceKey && isSpaceAllowed(decision.source.spaceKey, config)
  );
  return projectOk || spaceOk;
}

/**
 * Partitions a list of decisions into those eligible for ingestion and those
 * previously ingested that must now be removed from Teamwork Graph.
 *
 * @template {import('./decisionModel.js').Decision} T
 * @param {T[]} decisions
 * @param {import('./config.js').PrecedentConfig | null | undefined} config
 * @returns {{ toIngest: T[], toRemove: T[] }}
 */
export function partitionForGraph(decisions, config) {
  /** @type {T[]} */
  const toIngest = [];
  /** @type {T[]} */
  const toRemove = [];

  for (const d of decisions || []) {
    if (!d) continue;
    if (isGraphEligible(d, config)) {
      toIngest.push(d);
    } else if (d.graph?.ingested === true) {
      toRemove.push(d);
    }
  }

  return { toIngest, toRemove };
}
