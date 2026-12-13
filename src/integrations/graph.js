/**
 * @fileoverview Teamwork Graph mapper (`atlassian:document`) and batch ingestion wrapper.
 * Verified against `@forge/teamwork-graph@5.4.2` types.
 */

import { graph } from '@forge/teamwork-graph';
import { sanitizeDecisionForGraph } from '../core/sanitize.js';
import { recordIngestResult, recordRemovalResult } from '../store/ingestState.js';
import { logError, logEvent } from '../utils/logger.js';

const BATCH_SIZE = 50;

/**
 * Builds the external ID used for a decision in Teamwork Graph.
 *
 * @param {string} decisionId
 * @returns {string}
 */
export function buildGraphObjectId(decisionId) {
  return `precedent:decision:${decisionId}`;
}

/**
 * Maps a stored `Decision` into a sanitized `atlassian:document` payload
 * matching `@forge/teamwork-graph` `DocumentObject` schema.
 *
 * @param {import('../core/decisionModel.js').Decision} decision
 * @param {string} [fallbackSiteUrl='https://atlassian.net']
 */
export function toGraphObject(decision, fallbackSiteUrl = 'https://atlassian.net') {
  const safe = sanitizeDecisionForGraph(decision);
  const baseUrl = fallbackSiteUrl.replace(/\/$/, '');
  const resolvedUrl =
    safe.url ||
    (decision.source?.issueKey
      ? `${baseUrl}/browse/${decision.source.issueKey}`
      : `${baseUrl}/wiki`);

  const labels = ['decision', safe.status, safe.projectKey].filter(Boolean);

  /** @type {Record<string, any>} */
  const docObject = {
    schemaVersion: '2.0',
    id: buildGraphObjectId(safe.id),
    updateSequenceNumber: safe.seq,
    displayName: `Decision: ${safe.title}`,
    description: safe.summary,
    url: resolvedUrl,
    createdAt: safe.createdAt,
    lastUpdatedAt: safe.updatedAt,
    permissions: [
      {
        accessControls: [
          {
            principals: [{ type: 'ATLASSIAN_WORKSPACE' }],
          },
        ],
      },
    ],
    'atlassian:document': {
      type: {
        category: 'DOCUMENT',
        mimeType: 'text/plain',
      },
      content: {
        mimeType: 'text/plain',
        text: `${safe.title}\n${safe.summary}`,
      },
      labels,
    },
  };

  if (safe.relatedIssueKeys.length > 0) {
    docObject.associations = {
      updateSequenceNumber: safe.seq,
      lastUpdatedAt: safe.updatedAt,
      set: [
        {
          associationType: 'issueIdOrKeys',
          values: safe.relatedIssueKeys,
        },
      ],
    };
  }

  return docObject;
}

/**
 * Extracts decision ID from a `precedent:decision:<id>` external ID.
 *
 * @param {unknown} entityId
 * @returns {string | null}
 */
function extractDecisionId(entityId) {
  if (!entityId || typeof entityId !== 'object') return null;
  const raw =
    /** @type {any} */ (entityId).externalId ||
    /** @type {any} */ (entityId).id ||
    Object.values(entityId).find((v) => typeof v === 'string' && v.startsWith('precedent:decision:'));
  if (typeof raw === 'string' && raw.startsWith('precedent:decision:')) {
    return raw.slice('precedent:decision:'.length);
  }
  return null;
}

/**
 * Ingests decisions into Teamwork Graph in batches of up to 50 objects.
 * Inspects `results.rejected` and records ingest diagnostics.
 *
 * @param {string} connectionId
 * @param {Array<import('../core/decisionModel.js').Decision>} decisions
 * @param {{ siteUrl?: string, operationType?: 'NORMAL' | 'BACKFILL' }} [options]
 * @returns {Promise<{ succeededIds: string[], rejectedIds: string[], errors: unknown[] }>}
 */
export async function ingestDecisions(
  connectionId,
  decisions,
  { siteUrl = '', operationType = 'NORMAL' } = {}
) {
  if (!connectionId || !Array.isArray(decisions) || decisions.length === 0) {
    return { succeededIds: [], rejectedIds: [], errors: [] };
  }

  /** @type {string[]} */
  const allSucceeded = [];
  /** @type {string[]} */
  const allRejected = [];
  /** @type {unknown[]} */
  const allErrors = [];

  for (let i = 0; i < decisions.length; i += BATCH_SIZE) {
    const batch = decisions.slice(i, i + BATCH_SIZE);
    const objects = batch.map((d) => toGraphObject(d, siteUrl || undefined));

    try {
      const response = await graph.setObjects({
        connectionId,
        objects,
        operationType: /** @type {any} */ (operationType),
      });

      const rejectedList = response?.results?.rejected || [];
      const rejectedIdSet = new Set();
      for (const rej of rejectedList) {
        const dId = extractDecisionId(rej?.key?.entityId);
        if (dId) rejectedIdSet.add(dId);
        allErrors.push(rej);
      }

      for (const d of batch) {
        if (rejectedIdSet.has(d.id)) {
          allRejected.push(d.id);
        } else if (response?.success || rejectedList.length < batch.length) {
          allSucceeded.push(d.id);
        } else {
          allRejected.push(d.id);
        }
      }

      if (rejectedList.length > 0 || !response?.success) {
        logError('graph.ingest.partial_or_failed', response?.error || 'Rejected objects', {
          rejectedCount: rejectedList.length,
          batchCount: batch.length,
        });
      } else {
        logEvent('graph.ingest.batch_ok', {
          count: batch.length,
          outcome: 'ok',
        });
      }
    } catch (err) {
      logError('graph.ingest.exception', err, { batchCount: batch.length });
      for (const d of batch) {
        allRejected.push(d.id);
      }
      allErrors.push(err instanceof Error ? err.message : String(err));
    }
  }

  await recordIngestResult({
    succeededIds: allSucceeded,
    rejectedIds: allRejected,
    errorMessage: allErrors.length > 0 ? JSON.stringify(allErrors[0]).slice(0, 200) : null,
  });

  return { succeededIds: allSucceeded, rejectedIds: allRejected, errors: allErrors };
}

/**
 * Deletes decisions from Teamwork Graph in batches of up to 50 objects
 * (within the 100 externalIds/request limit). Never throws.
 *
 * @param {string} connectionId
 * @param {string[]} decisionIds
 * @returns {Promise<{ deletedIds: string[], failedIds: string[] }>}
 */
export async function deleteDecisionsFromGraph(connectionId, decisionIds) {
  if (!connectionId || !Array.isArray(decisionIds) || decisionIds.length === 0) {
    return { deletedIds: [], failedIds: [] };
  }

  const uniqueIds = [...new Set(decisionIds.filter(Boolean))];
  /** @type {string[]} */
  const deletedIds = [];
  /** @type {string[]} */
  const failedIds = [];
  /** @type {string | null} */
  let lastError = null;

  for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
    const batch = uniqueIds.slice(i, i + BATCH_SIZE);
    try {
      const response = await graph.deleteObjectsByExternalId({
        objectType: 'atlassian:document',
        externalIds: batch.map(buildGraphObjectId),
        connectionId,
      });

      if (response?.success) {
        deletedIds.push(...batch);
        logEvent('graph.delete.batch_ok', { count: batch.length, outcome: 'ok' });
      } else {
        failedIds.push(...batch);
        lastError = response?.error || 'deleteObjectsByExternalId returned success=false';
        logError('graph.delete.failed', lastError, { count: batch.length });
      }
    } catch (err) {
      failedIds.push(...batch);
      lastError = err instanceof Error ? err.message : String(err);
      logError('graph.delete.exception', err, { count: batch.length });
    }
  }

  await recordRemovalResult({
    deletedIds,
    failedIds,
    errorMessage: lastError ? lastError.slice(0, 200) : null,
  });

  return { deletedIds, failedIds };
}
