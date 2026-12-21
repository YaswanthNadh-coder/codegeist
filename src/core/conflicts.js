/**
 * @fileoverview Candidate conflict detection between an issue and active decisions.
 * Always presents results as "possible conflict" with an explainable reason and matched terms.
 */

import { ACTIVE_STATUSES } from './decisionModel.js';
import { extractRejectedTerms } from './detect.js';
import { buildTokens, computeIdf, similarity, tokenize } from './similarity.js';

const REVERSAL_CUE_PATTERNS = [
  { name: 'instead of', re: /\binstead\s+of\b/i },
  { name: 'replace', re: /\breplac(?:e|ing)\b/i },
  { name: 'migrate away from', re: /\bmigrat(?:e|ing)\s+(?:away\s+from|off|from)\b/i },
  { name: 'remove', re: /\bremov(?:e|ing)\b/i },
  { name: 'revert', re: /\brevert(?:ing)?\b/i },
  { name: 'switch to/from', re: /\bswitch(?:ing)?\s+(?:to|from|back\s+to)\b/i },
  { name: 'drop', re: /\bdrop(?:ping)?\b/i },
  { name: 'move off', re: /\bmov(?:e|ing)\s+off\b/i },
  { name: 'deprecate', re: /\bdeprecat(?:e|ing)\b/i },
  { name: 'stop using', re: /\bstop\s+using\b/i },
  { name: 'no longer use', re: /\bno\s+longer\s+us(?:e|ing)\b/i },
  { name: 'bring back', re: /\bbring\s+back\b/i },
  { name: 'roll back', re: /\broll\s*back\b/i },
  { name: 'override', re: /\boverrid(?:e|ing)\b/i },
];

const REINTRODUCE_ACTION_RE =
  /\b(?:use|add|build|implement|adopt|enable|introduce|switch\s+to|bring\s+back|create|migrate\s+to)\b/i;

const CONFLICT_NOISE_TERMS = new Set([
  'instead', 'rather', 'across', 'won', 'build', 'building', 'create', 'implement', 'revert',
  'drop', 'replace', 'switch', 'move', 'remove', 'deprecate', 'keep', 'add', 'prepare',
  'compare', 'audit', 'document', 'upgrade', 'custom', 'service', 'services', 'system',
  'internal', 'external', 'legacy', 'public', 'private', 'all', 'via', 'due', 'based',
  'design', 'review', 'check', 'support', 'back', 'items', 'flow', 'data', 'api', 'apis',
]);

/**
 * Finds candidate conflicts between a Jira issue and a list of stored decisions.
 *
 * @param {{
 *   issue: {
 *     key: string,
 *     projectKey?: string,
 *     summary: string,
 *     description?: string,
 *     components?: string[],
 *     labels?: string[],
 *     linkedIssueKeys?: string[]
 *   },
 *   decisions: Array<import('./decisionModel.js').Decision>,
 *   dismissals?: Array<{ issueKey: string, decisionId: string }>,
 *   threshold?: number,
 *   limit?: number
 * }} params
 * @returns {Array<{
 *   decisionId: string,
 *   decisionTitle: string,
 *   decisionStatus: string,
 *   decisionUrl: string,
 *   score: number,
 *   reason: string,
 *   matchedTerms: string[]
 * }>}
 */
export function findConflicts({
  issue,
  decisions,
  dismissals = [],
  threshold = 0.35,
  limit = 3,
}) {
  if (!issue || !Array.isArray(decisions) || decisions.length === 0) return [];

  const dismissedIds = new Set(
    dismissals
      .filter((d) => d.issueKey === issue.key)
      .map((d) => d.decisionId)
  );

  const issueText = `${issue.summary || ''} ${issue.description || ''}`.trim();
  if (!issueText) return [];

  const issueComponents = new Set((issue.components || []).map((c) => c.toLowerCase()));
  const issueLabels = new Set((issue.labels || []).map((l) => l.toLowerCase()));
  const issueProject = (issue.projectKey || issue.key.split('-')[0] || '').toUpperCase();
  const linkedKeys = new Set(issue.linkedIssueKeys || []);

  // Build content tokens from prose only so shared project labels (e.g. sprint/demo tags)
  // never manufacture topical overlap between unrelated decisions.
  const issueTokens = buildTokens(issueText, [], 60).filter((t) => !CONFLICT_NOISE_TERMS.has(t));
  const issueTokenSet = new Set(issueTokens);

  const activeDecisions = decisions.filter((d) => {
    if (!d || !ACTIVE_STATUSES.has(d.status)) return false;
    if (dismissedIds.has(d.id)) return false;
    if (d.source?.issueKey === issue.key) return false;
    const decProject = (d.scope?.projectKey || '').toUpperCase();
    const sameProject = !decProject || !issueProject || decProject === issueProject;
    const isLinked =
      linkedKeys.has(d.source?.issueKey || '') ||
      (d.relatedIssueKeys || []).some((k) => linkedKeys.has(k) || k === issue.key);
    return sameProject || isLinked;
  });

  if (activeDecisions.length === 0) return [];

  const decisionContentTokens = (decision) =>
    buildTokens(`${decision.title || ''} ${decision.summary || ''}`, [], 40).filter(
      (t) => !CONFLICT_NOISE_TERMS.has(t)
    );

  const idfMap = computeIdf([
    issueTokens,
    ...activeDecisions.map((d) => decisionContentTokens(d)),
  ]);

  const issueReversalCues = REVERSAL_CUE_PATTERNS.filter((p) => p.re.test(issueText)).map(
    (p) => p.name
  );
  const issueHasReintroduceAction = REINTRODUCE_ACTION_RE.test(issueText);

  /** @type {Array<{ decisionId: string, decisionTitle: string, decisionStatus: string, decisionUrl: string, score: number, reason: string, matchedTerms: string[] }>} */
  const candidates = [];

  for (const decision of activeDecisions) {
    const decTokens = decisionContentTokens(decision);
    const { score: baseSim, matchedTerms: rawMatchedTerms } = similarity(
      issueTokens,
      decTokens,
      idfMap
    );
    const matchedTerms = rawMatchedTerms.filter((t) => !CONFLICT_NOISE_TERMS.has(t));

    const decLabelSet = new Set(
      (decision.scope?.labels || []).flatMap((l) => tokenize(String(l)))
    );
    const titleAndKeywordTokens = new Set([
      ...tokenize(decision.title).filter((t) => !CONFLICT_NOISE_TERMS.has(t)),
      ...(decision.scope?.keywords || [])
        .flatMap((k) => tokenize(k))
        .filter((t) => !CONFLICT_NOISE_TERMS.has(t) && !decLabelSet.has(t)),
    ]);

    const coreMatches = matchedTerms.filter((t) => titleAndKeywordTokens.has(t));

    // Check if the issue mentions an approach explicitly rejected in the decision
    const rejectedTerms = extractRejectedTerms(
      `${decision.title} ${decision.summary} ${decision.rationale || ''}`
    );
    const reintroducedRejected = rejectedTerms.filter((t) => issueTokenSet.has(t));

    const hasReversalMatch =
      issueReversalCues.length > 0 &&
      (coreMatches.length >= 2 || (coreMatches.length >= 1 && baseSim >= 0.16));
    const hasRejectedReintroduction =
      reintroducedRejected.length > 0 && (issueHasReintroduceAction || issueReversalCues.length > 0);
    const hasStrongDirectOverlap = baseSim >= 0.55 && coreMatches.length >= 2;

    // Require genuine contradiction or strong core overlap — never surface weak/aligned matches
    if (!hasReversalMatch && !hasRejectedReintroduction && !hasStrongDirectOverlap) {
      continue;
    }

    const sharedComponents = (decision.scope?.components || []).filter((c) =>
      issueComponents.has(c.toLowerCase())
    ).length;
    const sharedLabels = (decision.scope?.labels || []).filter((l) =>
      issueLabels.has(l.toLowerCase())
    ).length;
    const isLinked =
      linkedKeys.has(decision.source?.issueKey || '') ||
      (decision.relatedIssueKeys || []).includes(issue.key);

    let score = baseSim;
    if (coreMatches.length > 0) {
      score += Math.min(0.18, coreMatches.length * 0.08);
    }
    if (sharedComponents > 0) {
      score += Math.min(0.18, sharedComponents * 0.1);
    }
    if (sharedLabels > 0) {
      score += Math.min(0.12, sharedLabels * 0.07);
    }
    if (isLinked) {
      score += 0.14;
    }
    if (hasReversalMatch) {
      score += 0.3;
    }
    if (hasRejectedReintroduction) {
      score += 0.34;
    }

    if (decision.status === 'proposed') {
      score *= 0.92;
    }

    const finalScore = Math.max(0, Math.min(1, Number(score.toFixed(3))));
    if (finalScore < threshold) continue;

    const allMatched = [...new Set([...matchedTerms, ...reintroducedRejected])].slice(0, 8);
    const reason = buildReason({
      hasReversalMatch,
      hasRejectedReintroduction,
      reintroducedRejected,
      issueReversalCues,
      coreMatches,
      sharedComponents,
    });

    candidates.push({
      decisionId: decision.id,
      decisionTitle: decision.title,
      decisionStatus: decision.status,
      decisionUrl: decision.source?.url || '',
      score: finalScore,
      reason,
      matchedTerms: allMatched,
    });
  }

  return candidates.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * @param {{
 *   hasReversalMatch: boolean,
 *   hasRejectedReintroduction: boolean,
 *   reintroducedRejected: string[],
 *   issueReversalCues: string[],
 *   coreMatches: string[],
 *   sharedComponents: number
 * }} info
 * @returns {string}
 */
function buildReason(info) {
  const parts = [];
  if (info.hasRejectedReintroduction) {
    parts.push(
      `Mentions previously rejected option (${info.reintroducedRejected.join(', ')})`
    );
  }
  if (info.hasReversalMatch) {
    parts.push(
      `Contains reversal cue (${info.issueReversalCues[0]}) overlapping decision terms`
    );
  }
  if (parts.length === 0 && info.coreMatches.length > 0) {
    parts.push(`Overlaps key decision terms (${info.coreMatches.slice(0, 4).join(', ')})`);
  }
  if (info.sharedComponents > 0) {
    parts.push('same component');
  }
  return `Possible conflict: ${parts.join('; ')}`;
}
