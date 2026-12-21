/**
 * @fileoverview Decision schema, validation, normalization, and factory helpers.
 */

import { randomUUID } from 'node:crypto';
import { extractIssueKeys } from '../utils/adf.js';
import { collapseWhitespace, truncate } from '../utils/text.js';
import { nowIso } from '../utils/time.js';
import { ValidationError } from '../utils/errors.js';
import { sanitizeText } from './sanitize.js';
import { buildTokens } from './similarity.js';

export const VALID_STATUSES = /** @type {const} */ ([
  'accepted',
  'proposed',
  'superseded',
  'reversed',
  'dismissed',
]);

export const ACTIVE_STATUSES = new Set(['accepted', 'proposed']);

export const VALID_SOURCE_TYPES = /** @type {const} */ ([
  'jira-comment',
  'jira-issue',
  'confluence-page',
  'confluence-comment',
  'manual',
  'agent',
]);

export const VALID_DETECTIONS = /** @type {const} */ (['heuristic', 'agent', 'manual']);

/**
 * @typedef {'accepted'|'proposed'|'superseded'|'reversed'|'dismissed'} DecisionStatus
 * @typedef {'jira-comment'|'jira-issue'|'confluence-page'|'confluence-comment'|'manual'|'agent'} DecisionSourceType
 * @typedef {'heuristic'|'agent'|'manual'} DecisionDetectionType
 *
 * @typedef {Object} DecisionSource
 * @property {DecisionSourceType} type
 * @property {string} [issueKey]
 * @property {string} [commentId]
 * @property {string} [pageId]
 * @property {string} [spaceKey]
 * @property {string} url
 *
 * @typedef {Object} DecisionScope
 * @property {string} projectKey
 * @property {string[]} components
 * @property {string[]} labels
 * @property {string[]} keywords
 *
 * @typedef {Object} Decision
 * @property {string} id
 * @property {number} seq
 * @property {string} title
 * @property {string} summary
 * @property {string} rationale
 * @property {DecisionStatus} status
 * @property {string} decidedAt
 * @property {string[]} decidedBy
 * @property {DecisionSource} source
 * @property {DecisionScope} scope
 * @property {string[]} relatedIssueKeys
 * @property {string} [supersedes]
 * @property {string} [supersededBy]
 * @property {number} confidence
 * @property {DecisionDetectionType} detection
 * @property {string[]} tokens
 * @property {{ ingested: boolean, lastSeq?: number }} graph
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {boolean} [sample]
 * @property {string[]} [cues]
 * @property {string} [snippet]
 * @property {string} [dismissReason]
 */

/**
 * Normalizes a string array: trims, removes empties, deduplicates.
 *
 * @param {unknown} arr
 * @param {number} [max=25]
 * @returns {string[]}
 */
export function normalizeStringList(arr, max = 25) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  /** @type {string[]} */
  const out = [];
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const val = item.trim();
    if (!val || seen.has(val)) continue;
    seen.add(val);
    out.push(val);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Validates raw decision creation input and throws `ValidationError` on invalid fields.
 *
 * @param {Record<string, any>} input
 */
export function validateDecisionInput(input) {
  if (!input || typeof input !== 'object') {
    throw new ValidationError('Decision input must be an object.');
  }
  if (typeof input.title !== 'string' || !input.title.trim()) {
    throw new ValidationError('Decision title is required.');
  }
  if (typeof input.summary !== 'string' || !input.summary.trim()) {
    throw new ValidationError('Decision summary is required.');
  }
  if (input.status !== undefined && !VALID_STATUSES.includes(input.status)) {
    throw new ValidationError(`Invalid decision status: ${input.status}`);
  }
  if (input.detection !== undefined && !VALID_DETECTIONS.includes(input.detection)) {
    throw new ValidationError(`Invalid detection type: ${input.detection}`);
  }
  if (input.source?.type !== undefined && !VALID_SOURCE_TYPES.includes(input.source.type)) {
    throw new ValidationError(`Invalid source type: ${input.source.type}`);
  }
}

/**
 * Creates a normalized `Decision` object ready for storage.
 *
 * @param {Record<string, any>} input
 * @param {number} [seq=1]
 * @returns {Decision}
 */
export function createDecisionRecord(input, seq = 1) {
  validateDecisionInput(input);

  const now = nowIso();
  const title = truncate(collapseWhitespace(input.title), 120);
  const summary = truncate(collapseWhitespace(input.summary), 500);
  const rationale = truncate(collapseWhitespace(input.rationale || ''), 1000);
  const status = input.status || 'accepted';
  const detection = input.detection || 'manual';
  const decidedAt = input.decidedAt || now;
  const decidedBy = normalizeStringList(input.decidedBy, 20);

  const source = {
    type: input.source?.type || 'manual',
    ...(input.source?.issueKey ? { issueKey: String(input.source.issueKey).trim() } : {}),
    ...(input.source?.commentId ? { commentId: String(input.source.commentId).trim() } : {}),
    ...(input.source?.pageId ? { pageId: String(input.source.pageId).trim() } : {}),
    ...(input.source?.spaceKey ? { spaceKey: String(input.source.spaceKey).trim() } : {}),
    url: typeof input.source?.url === 'string' ? input.source.url.trim() : '',
  };

  const scope = {
    projectKey: typeof input.scope?.projectKey === 'string'
      ? input.scope.projectKey.trim().toUpperCase()
      : '',
    components: normalizeStringList(input.scope?.components, 20),
    labels: normalizeStringList(input.scope?.labels, 25),
    keywords: normalizeStringList(input.scope?.keywords, 25),
  };

  const extractedKeys = extractIssueKeys(`${title} ${summary} ${rationale}`);
  const relatedIssueKeys = normalizeStringList(
    [
      ...(input.relatedIssueKeys || []),
      ...(source.issueKey ? [source.issueKey] : []),
      ...extractedKeys,
    ],
    30
  );

  const rawConfidence = typeof input.confidence === 'number' ? input.confidence : 1;
  const confidence = Math.max(0, Math.min(1, Number(rawConfidence.toFixed(3))));

  const tokens = buildTokens(
    `${title} ${summary} ${rationale}`,
    [...scope.keywords, ...scope.components, ...scope.labels],
    40
  );

  const cues = normalizeStringList(input.cues, 12);
  const snippet = typeof input.snippet === 'string' && input.snippet.trim()
    ? sanitizeText(input.snippet, 200)
    : '';
  const dismissReason = typeof input.dismissReason === 'string' && input.dismissReason.trim()
    ? sanitizeText(input.dismissReason, 300)
    : '';

  return {
    id: typeof input.id === 'string' && input.id.trim() ? input.id.trim() : randomUUID(),
    seq,
    title,
    summary,
    rationale,
    status,
    decidedAt,
    decidedBy,
    source,
    scope,
    relatedIssueKeys,
    ...(input.supersedes ? { supersedes: String(input.supersedes).trim() } : {}),
    ...(input.supersededBy ? { supersededBy: String(input.supersededBy).trim() } : {}),
    confidence,
    detection,
    tokens,
    graph: {
      ingested: Boolean(input.graph?.ingested),
      ...(input.graph?.lastSeq !== undefined ? { lastSeq: input.graph.lastSeq } : {}),
    },
    createdAt: input.createdAt || now,
    updatedAt: input.updatedAt || now,
    ...(input.sample ? { sample: true } : {}),
    ...(cues.length ? { cues } : {}),
    ...(snippet ? { snippet } : {}),
    ...(dismissReason ? { dismissReason } : {}),
  };
}
