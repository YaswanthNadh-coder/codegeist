/**
 * @fileoverview Jira issue created/updated trigger (`avi:jira:created:issue`, `avi:jira:updated:issue`).
 * Checks candidate conflicts against active decisions and optionally detects decision markers in description.
 */

import { InvocationError, InvocationErrorCode } from '@forge/events';
import { loadConfig } from '../../core/config.js';
import { findConflicts } from '../../core/conflicts.js';
import { extractDecision } from '../../core/detect.js';
import { isGraphEligible } from '../../core/graphEligibility.js';
import { isProjectAllowed } from '../../core/permissions.js';
import { addIssueComment, getIssue, getSiteBaseUrl, normalizeJiraIssue } from '../../integrations/jira.js';
import { recordActivity } from '../../store/activity.js';
import { syncIssueConflicts } from '../../store/conflicts.js';
import { createOrMergeDecision, listDecisionsByProject } from '../../store/decisions.js';
import {
  claimAutoCommentSlot,
  listDismissalsForIssue,
  saveLastConflictCheck,
} from '../../store/dismissals.js';
import { isTransientError } from '../../utils/errors.js';
import { createTimer } from '../../utils/logger.js';
import { enqueueGraphIngest } from '../async/enqueueIngest.js';

const RELEVANT_CHANGELOG_FIELDS = new Set(['summary', 'description', 'labels', 'Component', 'component', 'components']);

/**
 * Trigger handler for `avi:jira:created:issue` and `avi:jira:updated:issue`.
 *
 * @param {any} event
 */
export async function jiraIssueChanged(event) {
  if (event?.selfGenerated) return;

  const issueKey = event?.issue?.key || '';
  const projectKey =
    event?.issue?.fields?.project?.key || (issueKey ? issueKey.split('-')[0] : '');
  const timer = createTimer('trigger.jira_issue', { projectKey });

  try {
    // Filter out noisy status/assignee-only updates on updated events
    if (
      event?.eventType === 'avi:jira:updated:issue' &&
      Array.isArray(event?.changelog?.items) &&
      !event.changelog.items.some((item) => RELEVANT_CHANGELOG_FIELDS.has(item.field))
    ) {
      timer.done({ outcome: 'ignored_irrelevant_fields' });
      return;
    }

    const config = await loadConfig();
    if (!isProjectAllowed(projectKey, config)) {
      timer.done({ outcome: 'skipped_not_allowlisted' });
      return;
    }

    const [rawIssue, siteUrl] = await Promise.all([
      getIssue(issueKey, { asUser: false }),
      getSiteBaseUrl().catch(() => ''),
    ]);
    if (!rawIssue) {
      timer.done({ outcome: 'issue_not_found' });
      return;
    }

    const issue = normalizeJiraIssue(rawIssue, siteUrl);

    // 1. Check if the issue description/labels explicitly record a decision
    const hasMarker =
      /(?:^|\s)(?:\/decision|#decision)\b/i.test(`${issue.summary} ${issue.description}`) ||
      issue.labels.some((l) => l.toLowerCase() === 'decision');

    if (hasMarker) {
      const extracted = extractDecision(`${issue.summary}\n${issue.description}`, {
        labels: issue.labels,
        hasDecisionMarker: true,
      });
      if (extracted) {
        const authorId = issue.reporter?.accountId || event?.atlassianId || '';
        const { decision, created } = await createOrMergeDecision({
          title: extracted.title || issue.summary,
          summary: extracted.summary,
          rationale: extracted.rationale,
          status: extracted.status,
          decidedAt: issue.updated || issue.created || new Date().toISOString(),
          decidedBy: authorId ? [authorId] : [],
          source: {
            type: 'jira-issue',
            issueKey: issue.key,
            url: issue.url,
          },
          scope: {
            projectKey: issue.projectKey,
            components: issue.components,
            labels: issue.labels,
            keywords: extracted.keywords,
          },
          relatedIssueKeys: [issue.key, ...extracted.relatedIssueKeys],
          confidence: extracted.confidence,
          detection: 'heuristic',
          cues: extracted.cues,
          snippet: `${issue.summary} ${issue.description}`,
        });
        if (created && isGraphEligible(decision, config)) {
          await enqueueGraphIngest([decision.id], { operationType: 'NORMAL' });
        }
      }
    }

    // 2. Run conflict detection against active project decisions
    const [decisions, dismissals] = await Promise.all([
      listDecisionsByProject(issue.projectKey),
      listDismissalsForIssue(issue.key),
    ]);

    const conflicts = findConflicts({ issue, decisions, dismissals });
    await saveLastConflictCheck(issue.key, conflicts);
    await syncIssueConflicts({
      issueKey: issue.key,
      projectKey: issue.projectKey,
      issueSummary: issue.summary,
      issueUrl: issue.url,
      candidates: conflicts,
    });

    if (conflicts.length > 0) {
      await recordActivity({
        type: 'jira_issue',
        outcome: 'conflicts_found',
        source: issue.key,
        projectKey: issue.projectKey,
        score: conflicts[0].score,
        note: `${conflicts.length} possible conflict(s) vs "${conflicts[0].decisionTitle}"`,
      });
    } else {
      await recordActivity({
        type: 'jira_issue',
        outcome: 'checked_ok',
        source: issue.key,
        projectKey: issue.projectKey,
        note: 'No conflicts detected',
      });
    }

    // 3. Optional auto-comment on high-signal conflict (at most once per issue+decision pair)
    if (config.autoCommentOnConflict && conflicts.length > 0) {
      const top = conflicts[0];
      const claimed = await claimAutoCommentSlot(issue.key, top.decisionId);
      if (claimed) {
        const linkPart = top.decisionUrl ? ` (${top.decisionUrl})` : '';
        await addIssueComment(
          issue.key,
          `[Precedent] ${top.reason}\nRelated recorded decision: "${top.decisionTitle}"${linkPart}.\nMatched terms: ${top.matchedTerms.join(', ')}. Review in the Precedent panel to Confirm or Dismiss.`
        );
      }
    }

    timer.done({
      conflictsFound: conflicts.length,
      outcome: 'ok',
    });
  } catch (err) {
    await recordActivity({
      type: 'jira_issue',
      outcome: 'error',
      source: issueKey,
      projectKey,
      note: err instanceof Error ? err.message : 'Trigger failed',
    });
    timer.fail(err);
    if (isTransientError(err)) {
      return new InvocationError({
        retryAfter: 30,
        retryReason: InvocationErrorCode.FUNCTION_RETRY_REQUEST,
      });
    }
  }
}
