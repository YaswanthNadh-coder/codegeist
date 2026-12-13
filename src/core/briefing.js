/**
 * @fileoverview Assembles a structured, permission-checked work briefing for a Jira issue.
 */

import { adfToText } from '../utils/adf.js';
import { truncate } from '../utils/text.js';
import { isWithinDays, nowIso, toEpochMs } from '../utils/time.js';
import { getIssue, getIssueComments, getSiteBaseUrl, normalizeJiraIssue, searchJql } from '../integrations/jira.js';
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
    if (!prev) {
      people.set(accountId, {
        accountId,
        displayName: displayName || accountId,
        reason,
        lastActive: lastActive || '',
        weight,
      });
    } else {
      prev.weight += weight;
      if (displayName && prev.displayName === prev.accountId) {
        prev.displayName = displayName;
      }
      if (toEpochMs(lastActive) > toEpochMs(prev.lastActive)) {
        prev.lastActive = lastActive;
      }
    }
  };

  for (const d of decisions) {
    for (const accId of d.decidedBy || []) {
      upsert(accId, accId, `Decided "${truncate(d.title, 45)}"`, d.decidedAt, 3);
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
  const jql = buildRelatedIssuesJql(issue);
  const relatedIssues = jql ? await searchJql(jql, { asUser: true, maxResults: 25 }) : [];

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
  const whoToAsk = rankWhoToAsk({
    decisions: viewableDecisions,
    comments,
    relatedIssues,
    limit,
  });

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
 * Builds a bounded JQL query to fetch prior attempts & incidents in the same project/component.
 *
 * @param {{ projectKey: string, components: string[] }} issue
 * @returns {string}
 */
function buildRelatedIssuesJql(issue) {
  if (!issue.projectKey) return '';
  const escapedProject = issue.projectKey.replace(/[^A-Z0-9_]/gi, '');
  if (issue.components?.length) {
    const comps = issue.components
      .slice(0, 3)
      .map((c) => `"${c.replace(/"/g, '\\"')}"`)
      .join(', ');
    return `project = ${escapedProject} AND (component in (${comps}) OR issuetype in (Incident, Bug) OR resolution is not EMPTY) ORDER BY updated DESC`;
  }
  return `project = ${escapedProject} AND (issuetype in (Incident, Bug) OR resolution is not EMPTY) ORDER BY updated DESC`;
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
