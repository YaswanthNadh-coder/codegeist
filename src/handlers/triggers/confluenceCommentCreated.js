/**
 * @fileoverview Confluence comment trigger (`avi:confluence:created:comment`).
 */

import { InvocationError, InvocationErrorCode } from '@forge/events';
import { loadConfig } from '../../core/config.js';
import { extractDecision } from '../../core/detect.js';
import { isGraphEligible } from '../../core/graphEligibility.js';
import { isSpaceAllowed } from '../../core/permissions.js';
import { getFooterComment, getPage, getSpace } from '../../integrations/confluence.js';
import { getSiteBaseUrl } from '../../integrations/jira.js';
import { recordActivity } from '../../store/activity.js';
import { createOrMergeDecision } from '../../store/decisions.js';
import { isTransientError } from '../../utils/errors.js';
import { createTimer } from '../../utils/logger.js';
import { enqueueGraphIngest } from '../async/enqueueIngest.js';

/**
 * Trigger handler for `avi:confluence:created:comment`.
 *
 * @param {any} event
 */
export async function confluenceCommentCreated(event) {
  if (event?.selfGenerated) return;

  const commentId = event?.content?.id || event?.comment?.id || '';
  const timer = createTimer('trigger.confluence_comment');

  try {
    if (!commentId) {
      timer.done({ outcome: 'missing_comment_id' });
      return;
    }

    const [config, comment, siteUrl] = await Promise.all([
      loadConfig(),
      getFooterComment(String(commentId), { asUser: false }),
      getSiteBaseUrl().catch(() => ''),
    ]);

    if (!comment?.text) {
      timer.done({ outcome: 'empty_comment' });
      return;
    }

    const page = comment.pageId ? await getPage(comment.pageId, { asUser: false }) : null;
    const space = page?.spaceId ? await getSpace(page.spaceId, { asUser: false }) : null;
    const spaceKey = space?.key || '';

    if (!isSpaceAllowed(spaceKey, config)) {
      timer.done({ outcome: 'skipped_not_allowlisted', projectKey: spaceKey });
      return;
    }

    const extracted = extractDecision(comment.text);
    if (!extracted || extracted.confidence < config.confidenceThreshold) {
      await recordActivity({
        type: 'confluence_comment',
        outcome: 'below_threshold',
        source: comment.id,
        projectKey: spaceKey,
        score: extracted?.confidence || 0,
      });
      timer.done({ outcome: 'below_threshold', projectKey: spaceKey });
      return;
    }

    const fullUrl =
      siteUrl && (comment.webUrl || page?.webUrl)
        ? `${siteUrl}${comment.webUrl || page?.webUrl}`
        : comment.webUrl || '';

    const projectKeyGuess =
      extracted.relatedIssueKeys[0]?.split('-')[0] || spaceKey.toUpperCase();

    const { decision, created } = await createOrMergeDecision({
      title: extracted.title,
      summary: extracted.summary,
      rationale: extracted.rationale,
      status: extracted.status,
      decidedAt: comment.createdAt || new Date().toISOString(),
      decidedBy: comment.authorId ? [comment.authorId] : [],
      source: {
        type: 'confluence-comment',
        commentId: comment.id,
        pageId: comment.pageId,
        spaceKey: spaceKey.toUpperCase(),
        url: fullUrl,
      },
      scope: {
        projectKey: projectKeyGuess,
        components: [],
        labels: [],
        keywords: extracted.keywords,
      },
      relatedIssueKeys: extracted.relatedIssueKeys,
      confidence: extracted.confidence,
      detection: 'heuristic',
      cues: extracted.cues,
      snippet: comment.text,
    });

    if (created && isGraphEligible(decision, config)) {
      await enqueueGraphIngest([decision.id], { operationType: 'NORMAL' });
    }

    await recordActivity({
      type: 'confluence_comment',
      outcome: created ? 'created' : 'deduped',
      source: comment.id,
      projectKey: spaceKey,
      score: extracted.confidence,
      note: decision.title,
    });

    timer.done({
      projectKey: spaceKey,
      decisionId: decision.id,
      created,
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
