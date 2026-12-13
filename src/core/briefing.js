/**
 * @fileoverview Assembles a structured, permission-checked work briefing for a Jira issue.
 */

import { adfToText } from '../utils/adf.js';
import { logWarn } from '../utils/logger.js';
import { truncate } from '../utils/text.js';
import { isWithinDays, nowIso, toEpochMs } from '../utils/time.js';
import {
  getIssue,
  getIssueComments,
  getSiteBaseUrl,
  getUserDisplayNames,
  normalizeJiraIssue,
  searchJql,
} from '../integrations/jira.js';
import { listDecisionsByIssue, listDecisionsByProject } from '../store/decisions.js';
import { listDismissalsForIssue } from '../store/dismissals.js';
import { ACTIVE_STATUSES } from './decisionModel.js';
import { findConflicts } from './conflicts.js';
import { filterViewableDecisions } from './permissions.js';
import { buildTokens, similarity } from './similarity.js';

const DEFAULT_LIST_LIMIT = 5;

/**
 * Finds prior failed/reopened attempts and related incidents for an issue or component.
 * Pure aggregation over Jira search results so it can be unit-tested.
 *
 * @param {{
 *   targetIssueKey?: string,
 *   issues: any[],
 *   siteUrl?: string,
 *   limit?: number
 * }} params
 */
export function classifyPriorWork({ targetIssueKey = '', issues = [], siteUrl = '', limit = DEFAULT_LIST_LIMIT }) {
  /** @type {any[]} */
  const priorAttempts = [];
  /** @type {any[]} */
  const incidents = [];

  for (const raw of issues) {
    if (!raw?.key || raw.key === targetIssueKey) continue;
    const f = raw.fields || {};
    const resolutionName = (f.resolution?.name || '').toLowerCase();
    const issueTypeName = (f.issuetype?.name || '').toLowerCase();
    const priorityName = (f.priority?.name || '').toLowerCase();
    const labels = Array.isArray(f.labels) ? f.labels.map((l) => String(l).toLowerCase()) : [];

    const summaryItem = {
      key: raw.key,
      summary: truncate(f.summary || '', 140),
      status: f.status?.name || '',
      resolution: f.resolution?.name || '',
      issueType: f.issuetype?.name || '',
      priority: f.priority?.name || '',
      updated: f.updated || '',
      url: siteUrl ? `${siteUrl}/browse/${raw.key}` : '',
    };

    const isRejectedResolution =
      resolutionName.includes("won't do") ||
      resolutionName.includes('wont do') ||
      resolutionName.includes('duplicate') ||
      resolutionName.includes('rejected') ||
      resolutionName.includes("won't fix");

    const hasRevertedLabel = labels.some((l) => l.includes('revert') || l.includes('reopened'));

    if (isRejectedResolution || hasRevertedLabel) {
      priorAttempts.push({
        ...summaryItem,
        reason: isRejectedResolution
          ? `Resolved as ${f.resolution?.name}`
          : 'Reverted/reopened prior attempt',
      });
    }

    const isIncidentOrHighBug =
      (issueTypeName.includes('incident') ||
        (issueTypeName.includes('bug') &&
          (priorityName === 'highest' ||
            priorityName === 'high' ||
            labels.includes('incident') ||
            labels.includes('sev1') ||
            labels.includes('sev2')))) &&
      isWithinDays(f.updated || f.created, 180);

    if (isIncidentOrHighBug) {
      incidents.push(summaryItem);
    }
  }

  return {
    priorAttempts: priorAttempts.slice(0, limit),
    priorAttemptsTruncated: priorAttempts.length > limit,
    incidents: incidents.slice(0, limit),
    incidentsTruncated: incidents.length > limit,
  };
}

/**
 * Extracts unresolved questions (`?` in last 30 days) from Jira issue comments.
 *
 * @param {any[]} comments
 * @param {{ limit?: number }} [options]
 */
export function extractOpenQuestions(comments = [], { limit = DEFAULT_LIST_LIMIT } = {}) {
  /** @type {Array<{ commentId: string, author: string, text: string, created: string }>} */
  const questions = [];
  for (const c of comments) {
    if (!isWithinDays(c?.created, 30)) continue;
    const text = adfToText(c?.body);
    if (!text || !text.includes('?')) continue;
    const questionLine =
      text
        .split('\n')
        .find((line) => line.includes('?')) || text;
    questions.push({
      commentId: String(c.id || ''),
      author: c.author?.displayName || 'Unknown',
      text: truncate(questionLine, 220),
      created: c.created || '',
    });
  }
  return {
    openQuestions: questions.slice(0, limit),
    openQuestionsTruncated: questions.length > limit,
  };
}

/**
 * Computes "who to ask" from decision authors, issue assignees/reporters, and comment authors.
 *
 * @param {{
 *   decisions: Array<import('./decisionModel.js').Decision>,
 *   comments?: any[],
 *   relatedIssues?: any[],
 *   limit?: number
 * }} params
 */
export function rankWhoToAsk({ decisions = [], comments = [], relatedIssues = [], limit = DEFAULT_LIST_LIMIT }) {
  /** @type {Map<string, { accountId: string, displayName: string, reason: string, lastActive: string, weight: number }>} */
  const people = new Map();

  const upsert = (accountId, displayName, reason, lastActive, weight) => {
    if (!accountId) return;
    const prev = people.get(accountId);
    const cleanName =
      typeof displayName === 'string' && displayName.trim() && displayName.trim() !== accountId
        ? displayName.trim()
        : '';
    if (!prev) {
      people.set(accountId, {
        accountId,
        displayName: cleanName || 'Unknown user',
        reason,
        lastActive: lastActive || '',
        weight,
      });
    } else {
      prev.weight += weight;
      if (cleanName && prev.displayName === 'Unknown user') {
        prev.displayName = cleanName;
      }
      if (toEpochMs(lastActive) > toEpochMs(prev.lastActive)) {
        prev.lastActive = lastActive;
      }
    }
  };

  for (const d of decisions) {
    for (const accId of d.decidedBy || []) {
      upsert(accId, '', `Decided "${truncate(d.title, 45)}"`, d.decidedAt, 3);
    }
  }

  for (const c of comments) {
    if (c?.author?.accountId) {
      upsert(
        c.author.accountId,
        c.author.displayName,
        'Commented on issue',
        c.updated || c.created || '',
        2
      );
    }
  }

  for (const raw of relatedIssues) {
    const f = raw?.fields || {};
    if (f.assignee?.accountId) {
      upsert(f.assignee.accountId, f.assignee.displayName, `Worked on ${raw.key}`, f.updated || '', 1.5);
    }
    if (f.reporter?.accountId) {
      upsert(f.reporter.accountId, f.reporter.displayName, `Reported ${raw.key}`, f.created || '', 1);
    }
  }

  const ranked = [...people.values()]
    .sort((a, b) => b.weight - a.weight || toEpochMs(b.lastActive) - toEpochMs(a.lastActive))
    .slice(0, limit)
    .map(({ weight: _w, ...rest }) => rest);

  return ranked;
}

/**
 * Resolves human-readable display names for any ranked contributors still labeled `"Unknown user"`.
 * Never outputs a raw `accountId` as `displayName`.
 *
 * @param {Array<{ accountId: string, displayName: string, reason: string, lastActive: string }>} people
 */
export async function enrichWhoToAskDisplayNames(people) {
  const unresolvedIds = (people || [])
    .filter((p) => p?.accountId && (!p.displayName || p.displayName === 'Unknown user' || p.displayName === p.accountId))
    .map((p) => p.accountId);

  if (unresolvedIds.length === 0 || typeof getUserDisplayNames !== 'function') {
    return people;
  }

  try {
    const names = await getUserDisplayNames(unresolvedIds);
    return people.map((p) => {
      const resolved = names?.get(p.accountId);
      const safeName =
        resolved && resolved !== p.accountId
          ? resolved
          : p.displayName && p.displayName !== p.accountId
            ? p.displayName
            : 'Unknown user';
      return { ...p, displayName: safeName };
    });
  } catch {
    return people;
  }
}

/**
 * Builds the full work briefing for a Jira issue, respecting caller permissions via `asUser()`.
 *
 * @param {string} issueKey
 * @param {{ limit?: number }} [options]
 */
export async function buildWorkBriefing(issueKey, { limit = DEFAULT_LIST_LIMIT } = {}) {
  const siteUrl = await getSiteBaseUrl().catch(() => '');
  const rawIssue = await getIssue(issueKey, { asUser: true, expandChangelog: true });
  if (!rawIssue) {
    return null;
  }

  const issue = normalizeJiraIssue(rawIssue, siteUrl);
  const [projectDecisions, directDecisions, dismissals, comments] = await Promise.all([
    listDecisionsByProject(issue.projectKey),
    listDecisionsByIssue(issue.key),
    listDismissalsForIssue(issue.key),
    getIssueComments(issue.key, { asUser: true, maxResults: 40 }),
  ]);

  // Merge project + directly linked decisions uniquely
  const mergedMap = new Map();
  for (const d of [...directDecisions, ...projectDecisions]) {
    mergedMap.set(d.id, d);
  }
  const viewableDecisions = await filterViewableDecisions([...mergedMap.values()]);

  // Score topical relevance of active decisions + include supersession references
  const issueTokens = buildTokens(
    `${issue.summary} ${issue.description}`,
    [...issue.components, ...issue.labels],
    50
  );

  const relevantDecisions = viewableDecisions
    .filter((d) => ACTIVE_STATUSES.has(d.status) || d.relatedIssueKeys.includes(issue.key))
    .map((d) => {
      const direct = d.relatedIssueKeys.includes(issue.key) || d.source?.issueKey === issue.key;
      const { score } = similarity(issueTokens, d.tokens || []);
      return { d, relevance: direct ? 1 : score };
    })
    .filter((x) => x.relevance > 0.08 || viewableDecisions.length <= limit)
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, limit)
    .map(({ d }) => ({
      id: d.id,
      title: d.title,
      summary: d.summary,
      status: d.status,
      decidedAt: d.decidedAt,
      url: d.source?.url || '',
      supersedes: d.supersedes || null,
      supersededBy: d.supersededBy || null,
    }));

  const conflicts = findConflicts({
    issue,
    decisions: viewableDecisions,
    dismissals,
    limit,
  });

  // Search related issues in same project/components for prior attempts and incidents
  const relatedIssues = await fetchRelatedIssues(issue);

  const { priorAttempts, priorAttemptsTruncated, incidents, incidentsTruncated } =
    classifyPriorWork({
      targetIssueKey: issue.key,
      issues: relatedIssues,
      siteUrl,
      limit,
    });

  // Check changelog reopen count on target issue or linked "is caused by"/"reverts" links
  const reopenedCount = countStatusReopens(rawIssue.changelog?.histories || []);
  const linkedReverts = (rawIssue.fields?.issuelinks || [])
    .filter((l) => /revert|cause/i.test(l?.type?.inward || l?.type?.outward || ''))
    .map((l) => {
      const target = l.outwardIssue || l.inwardIssue;
      return target
        ? {
            key: target.key,
            summary: target.fields?.summary || '',
            status: target.fields?.status?.name || '',
            reason: l.type?.outward || l.type?.inward || 'Linked issue',
            url: siteUrl ? `${siteUrl}/browse/${target.key}` : '',
          }
        : null;
    })
    .filter(Boolean);

  const combinedPriorAttempts = [...linkedReverts, ...priorAttempts].slice(0, limit);
  const { openQuestions, openQuestionsTruncated } = extractOpenQuestions(comments, { limit });
  const rankedWho = rankWhoToAsk({
    decisions: viewableDecisions,
    comments,
    relatedIssues,
    limit,
  });
  const whoToAsk = await enrichWhoToAskDisplayNames(rankedWho);

  return {
    issue: {
      key: issue.key,
      summary: issue.summary,
      status: issue.status,
      components: issue.components,
      labels: issue.labels,
      reopenedCount,
      url: issue.url,
    },
    decisions: relevantDecisions,
    decisionsTruncated: viewableDecisions.length > relevantDecisions.length,
    conflicts,
    priorAttempts: combinedPriorAttempts,
    priorAttemptsTruncated,
    incidents,
    incidentsTruncated,
    whoToAsk,
    openQuestions,
    openQuestionsTruncated,
    generatedAt: nowIso(),
  };
}

/**
 * Builds bounded JQL queries for prior attempts and incidents.
 * Deliberately avoids `issuetype`/`priority` value lists: Jira rejects the whole query (HTTP 400)
 * when a named value does not exist in the project, and classification happens in code anyway.
 *
 * @param {{ projectKey: string, components: string[] }} issue
 * @returns {string[]}
 */
export function buildRelatedIssuesJqls(issue) {
  if (!issue?.projectKey) return [];
  const project = issue.projectKey.replace(/[^A-Z0-9_]/gi, '');
  if (!project) return [];
  const comps = (issue.components || [])
    .slice(0, 3)
    .map((c) => `"${String(c).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`)
    .join(', ');
  const scope = comps ? ` AND component in (${comps})` : '';
  return [
    // resolved as Won't Do / Duplicate / Rejected etc. (classified in code)
    `project = ${project}${scope} AND resolution is not EMPTY ORDER BY updated DESC`,
    // recent activity pool for incidents / high-severity bugs (classified in code)
    `project = ${project}${scope} AND updated >= -180d ORDER BY updated DESC`,
  ];
}

/**
 * Runs the related-issue queries; a failing query is logged and skipped, never fatal.
 *
 * @param {{ projectKey: string, components: string[] }} issue
 * @returns {Promise<any[]>}
 */
async function fetchRelatedIssues(issue) {
  const byKey = new Map();
  for (const jql of buildRelatedIssuesJqls(issue)) {
    try {
      const rows = await searchJql(jql, { asUser: true, maxResults: 25 });
      for (const row of rows) {
        if (row?.key && !byKey.has(row.key)) byKey.set(row.key, row);
      }
    } catch (err) {
      logWarn('briefing.related_query_failed', {
        outcome: 'skipped',
        error: err instanceof Error ? err.message.slice(0, 160) : 'unknown',
      });
    }
  }
  return [...byKey.values()];
}

/**
 * Counts how many times an issue transitioned back from Done/Closed/Resolved into active work.
 *
 * @param {any[]} histories
 * @returns {number}
 */
function countStatusReopens(histories) {
  let reopens = 0;
  for (const h of histories) {
    for (const item of h?.items || []) {
      if (
        item.field === 'status' &&
        /done|closed|resolved/i.test(item.fromString || '') &&
        !/done|closed|resolved/i.test(item.toString || '')
      ) {
        reopens += 1;
      }
    }
  }
  return reopens;
}
