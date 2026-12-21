/**
 * @fileoverview Jira comment trigger (`avi:jira:commented:issue`).
 * Detects and stores decisions in allow-listed projects.
 */

import { InvocationError, InvocationErrorCode } from '@forge/events';
import { loadConfig } from '../../core/config.js';
import { extractDecision } from '../../core/detect.js';
import { isGraphEligible } from '../../core/graphEligibility.js';
import { isProjectAllowed } from '../../core/permissions.js';
import { getIssue, getIssueComment, getSiteBaseUrl, normalizeJiraIssue } from '../../integrations/jira.js';
import { recordActivity } from '../../store/activity.js';
import { createOrMergeDecision } from '../../store/decisions.js';
import { adfToText } from '../../utils/adf.js';
import { isTransientError } from '../../utils/errors.js';
import { createTimer } from '../../utils/logger.js';
import { enqueueGraphIngest } from '../async/enqueueIngest.js';

/**
 * Trigger handler for `avi:jira:commented:issue`.
 *
 * @param {any} event
 */
export async function jiraCommentCreated(event) {
  if (event?.selfGenerated) return;

  const issueKey = event?.issue?.key || '';
  const commentId = event?.comment?.id ? String(event.comment.id) : '';
  const projectKey =
    event?.issue?.fields?.project?.key || (issueKey ? issueKey.split('-')[0] : '');

  const timer = createTimer('trigger.jira_comment', { projectKey });

  try {
    const config = await loadConfig();
    if (!isProjectAllowed(projectKey, config)) {
      await recordActivity({
        type: 'jira_comment',
        outcome: 'skipped_not_allowlisted',
        source: issueKey,
        projectKey,
        note: 'Project is not allow-listed in Precedent settings',
      });
      timer.done({ outcome: 'skipped_not_allowlisted' });
      return;
    }

    // Read full comment and issue metadata as app to ensure ADF body + components/labels are present
    const [rawComment, rawIssue, siteUrl] = await Promise.all([
      commentId && issueKey ? getIssueComment(issueKey, commentId) : Promise.resolve(event?.comment),
      issueKey ? getIssue(issueKey, { asUser: false }) : Promise.resolve(event?.issue),
      getSiteBaseUrl().catch(() => ''),
    ]);

    const commentObj = rawComment || event?.comment;
    const text = adfToText(commentObj?.body);
    if (!text) {
      timer.done({ outcome: 'empty_body' });
      return;
    }

    const issue = rawIssue ? normalizeJiraIssue(rawIssue, siteUrl) : {
      key: issueKey,
      projectKey,
      components: [],
      labels: [],
      url: siteUrl && issueKey ? `${siteUrl}/browse/${issueKey}` : '',
    };

    const extracted = extractDecision(text, {
      labels: issue.labels,
    });

    if (!extracted || extracted.confidence < config.confidenceThreshold) {
      await recordActivity({
        type: 'jira_comment',
        outcome: 'below_threshold',
        source: issue.key,
        projectKey: issue.projectKey,
        score: extracted?.confidence || 0,
        note: `Score below threshold (${config.confidenceThreshold})`,
      });
      timer.done({
        outcome: 'below_threshold',
        score: extracted?.confidence || 0,
      });
      return;
    }

    const authorId =
      commentObj?.author?.accountId ||
      event?.atlassianId ||
      '';

    const { decision, created } = await createOrMergeDecision({
      title: extracted.title,
      summary: extracted.summary,
      rationale: extracted.rationale,
      status: extracted.status,
      decidedAt: commentObj?.created || new Date().toISOString(),
      decidedBy: authorId ? [authorId] : [],
      source: {
        type: 'jira-comment',
        issueKey: issue.key,
        commentId,
        url: issue.url
          ? `${issue.url}${commentId ? `?focusedCommentId=${commentId}` : ''}`
          : '',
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
      snippet: text,
    });

    if (created && isGraphEligible(decision, config)) {
      await enqueueGraphIngest([decision.id], { operationType: 'NORMAL' });
    }

    await recordActivity({
      type: 'jira_comment',
      outcome: created ? 'created' : 'deduped',
      source: issue.key,
      projectKey: issue.projectKey,
      score: extracted.confidence,
      note: decision.title,
    });

    timer.done({
      decisionId: decision.id,
      created,
      status: decision.status,
      outcome: created ? 'created' : 'deduped',
    });
  } catch (err) {
    await recordActivity({
      type: 'jira_comment',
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
