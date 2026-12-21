/**
 * @fileoverview Confluence page trigger (`avi:confluence:created:page`, `avi:confluence:updated:page`).
 */

import { InvocationError, InvocationErrorCode } from '@forge/events';
import { loadConfig } from '../../core/config.js';
import { extractDecision } from '../../core/detect.js';
import { isGraphEligible } from '../../core/graphEligibility.js';
import { isSpaceAllowed } from '../../core/permissions.js';
import { getPage, getSpace } from '../../integrations/confluence.js';
import { getSiteBaseUrl } from '../../integrations/jira.js';
import { recordActivity } from '../../store/activity.js';
import { createOrMergeDecision } from '../../store/decisions.js';
import { isTransientError } from '../../utils/errors.js';
import { createTimer } from '../../utils/logger.js';
import { enqueueGraphIngest } from '../async/enqueueIngest.js';

/**
 * Trigger handler for Confluence page create/update events.
 *
 * @param {any} event
 */
export async function confluencePageChanged(event) {
  if (event?.selfGenerated) return;

  const pageId = event?.content?.id ? String(event.content.id) : '';
  const timer = createTimer('trigger.confluence_page');

  try {
    if (!pageId) {
      timer.done({ outcome: 'missing_page_id' });
      return;
    }

    const [config, page, siteUrl] = await Promise.all([
      loadConfig(),
      getPage(pageId, { asUser: false }),
      getSiteBaseUrl().catch(() => ''),
    ]);

    if (!page) {
      timer.done({ outcome: 'page_not_found' });
      return;
    }

    const space = page.spaceId ? await getSpace(page.spaceId, { asUser: false }) : null;
    const spaceKey = space?.key || event?.content?.space?.key || '';
    if (!isSpaceAllowed(spaceKey, config)) {
      timer.done({ outcome: 'skipped_not_allowlisted', projectKey: spaceKey });
      return;
    }

    const isAdrPage = /\badr\b|decision/i.test(page.title);
    const extracted = extractDecision(`${page.title}\n\n${page.text}`, {
      isAdrPage,
      titleHint: page.title,
    });

    if (!extracted || extracted.confidence < config.confidenceThreshold) {
      await recordActivity({
        type: 'confluence_page',
        outcome: 'below_threshold',
        source: page.id,
        projectKey: spaceKey,
        score: extracted?.confidence || 0,
        note: page.title,
      });
      timer.done({ outcome: 'below_threshold', projectKey: spaceKey });
      return;
    }

    const fullUrl = siteUrl && page.webUrl ? `${siteUrl}${page.webUrl}` : page.webUrl;
    const projectKeyGuess =
      extracted.relatedIssueKeys[0]?.split('-')[0] || spaceKey.toUpperCase();

    const { decision, created } = await createOrMergeDecision({
      title: extracted.title,
      summary: extracted.summary,
      rationale: extracted.rationale,
      status: extracted.status,
      decidedAt: page.createdAt || new Date().toISOString(),
      decidedBy: page.authorId ? [page.authorId] : [],
      source: {
        type: 'confluence-page',
        pageId: page.id,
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
      snippet: page.text,
    });

    if (created && isGraphEligible(decision, config)) {
      await enqueueGraphIngest([decision.id], { operationType: 'NORMAL' });
    }

    await recordActivity({
      type: 'confluence_page',
      outcome: created ? 'created' : 'deduped',
      source: page.id,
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
