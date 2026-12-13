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
    });

    if (created && isGraphEligible(decision, config)) {
      await enqueueGraphIngest([decision.id], { operationType: 'NORMAL' });
    }

    timer.done({
      decisionId: decision.id,
      created,
      status: decision.status,
      outcome: created ? 'created' : 'deduped',
    });
  } catch (err) {
    timer.fail(err);
    if (isTransientError(err)) {
      return new InvocationError({
        retryAfter: 30,
        retryReason: InvocationErrorCode.FUNCTION_RETRY_REQUEST,
      });
    }
  }
}
