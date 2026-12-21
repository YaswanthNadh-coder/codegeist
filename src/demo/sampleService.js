/**
 * @fileoverview Shared idempotent loader and remover for sample decisions.
 * Keeps demo data strictly isolated from Teamwork Graph ingestion.
 */

import { loadConfig } from '../core/config.js';
import { isProjectAllowed } from '../core/permissions.js';
import { recordActivity } from '../store/activity.js';
import { createOrMergeDecision, deleteDecision, listAllDecisions } from '../store/decisions.js';
import { buildSampleDecisionInputs } from './sampleDecisions.js';

/**
 * Loads the 10 `[Sample]` decisions into an allow-listed project idempotently.
 *
 * @param {string} projectKey
 * @returns {Promise<{ created?: number, totalSamples?: number, projectKey?: string, error?: string }>}
 */
export async function loadSampleDecisions(projectKey) {
  const config = await loadConfig();
  const key = String(projectKey || config.allowedProjects?.[0] || '').trim().toUpperCase();
  if (!key) {
    return { error: 'Allow-list a Jira project in Precedent settings before loading sample data.' };
  }
  if (!isProjectAllowed(key, config)) {
    return {
      error: `Project ${key} is not allow-listed. Save ${key} in Precedent settings first.`,
    };
  }

  const inputs = buildSampleDecisionInputs(key);
  let created = 0;
  for (const input of inputs) {
    const res = await createOrMergeDecision(input);
    if (res.created) created += 1;
  }

  await recordActivity({
    type: 'sample_data',
    outcome: 'created',
    source: key,
    projectKey: key,
    note: `Loaded ${created} new sample decision(s) (skipped ${inputs.length - created} existing)`,
  });

  return { created, totalSamples: inputs.length, projectKey: key };
}

/**
 * Deletes only records marked `sample: true` along with their KVS index entries.
 *
 * @returns {Promise<{ removed: number }>}
 */
export async function removeSampleDecisions() {
  const all = await listAllDecisions({ maxItems: 500 });
  const samples = all.filter((d) => d.sample === true);
  let removed = 0;
  for (const s of samples) {
    if (await deleteDecision(s.id)) removed += 1;
  }

  await recordActivity({
    type: 'sample_data',
    outcome: 'dismissed',
    source: 'sample',
    note: `Removed ${removed} sample decision(s)`,
  });

  return { removed };
}
