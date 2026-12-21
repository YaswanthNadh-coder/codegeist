/**
 * @fileoverview Action: `supersede-decision`.
 * Marks an older decision as superseded by an existing or newly created replacement decision.
 */

import { loadConfig } from '../../core/config.js';
import { isGraphEligible } from '../../core/graphEligibility.js';
import { canUserViewDecision } from '../../core/permissions.js';
import {
  createOrMergeDecision,
  getDecision,
  markSuperseded,
} from '../../store/decisions.js';
import { createTimer } from '../../utils/logger.js';
import { enqueueGraphIngest } from '../async/enqueueIngest.js';
import { actionError, capActionResult } from '../../utils/actionResult.js';

/**
 * @param {any} payload
 * @param {any} context
 */
export async function supersedeDecision(payload, context) {
  const args = payload?.inputs && typeof payload.inputs === 'object' ? payload.inputs : payload || {};
  const decisionId = typeof args.decisionId === 'string' ? args.decisionId.trim() : '';
  const newDecisionId = typeof args.newDecisionId === 'string' ? args.newDecisionId.trim() : '';
  const newTitle = typeof args.newTitle === 'string' ? args.newTitle.trim() : '';
  const reason = typeof args.reason === 'string' ? args.reason.trim() : '';

  const timer = createTimer('action.supersede_decision', { decisionId });

  if (!decisionId || (!newDecisionId && !newTitle)) {
    timer.done({ outcome: 'invalid_input' });
    return { error: 'Provide decisionId and either newDecisionId or newTitle.' };
  }

  try {
    const oldDec = await getDecision(decisionId);
    if (!oldDec) {
      timer.done({ outcome: 'not_found' });
      return { error: `Decision ${decisionId} not found.` };
    }

    if (!(await canUserViewDecision(oldDec))) {
      timer.done({ outcome: 'forbidden' });
      return { error: 'You do not have permission to supersede this decision.' };
    }

    let replacementId = newDecisionId;
    if (replacementId) {
      if (replacementId === oldDec.id) {
        timer.done({ outcome: 'invalid_self_supersede' });
        return { error: 'A decision cannot supersede itself.' };
      }
      const existingReplacement = await getDecision(replacementId);
      if (!existingReplacement) {
        timer.done({ outcome: 'replacement_not_found' });
        return { error: `Replacement decision ${replacementId} not found.` };
      }
      if (!(await canUserViewDecision(existingReplacement))) {
        timer.done({ outcome: 'replacement_forbidden' });
        return { error: 'You do not have permission to reference that replacement decision.' };
      }
    } else if (newTitle) {
      const { decision: created } = await createOrMergeDecision({
        title: newTitle,
        summary: reason || `Supersedes "${oldDec.title}"`,
        rationale: reason,
        status: 'accepted',
        decidedBy: context?.accountId ? [context.accountId] : [],
        source: {
          type: 'agent',
          ...(oldDec.source?.issueKey ? { issueKey: oldDec.source.issueKey } : {}),
          url: oldDec.source?.url || '',
        },
        scope: oldDec.scope,
        relatedIssueKeys: oldDec.relatedIssueKeys,
        supersedes: oldDec.id,
        confidence: 1,
        detection: 'agent',
      });
      replacementId = created.id;
    }

    const updated = await markSuperseded({ decisionId: oldDec.id, newDecisionId: replacementId });

    const config = await loadConfig();
    if (isGraphEligible(updated || oldDec, config) || oldDec.graph?.ingested === true) {
      await enqueueGraphIngest([oldDec.id, replacementId].filter(Boolean), {
        operationType: 'NORMAL',
        force: oldDec.graph?.ingested === true,
      });
    }

    timer.done({ outcome: 'ok', replacementId });
    return capActionResult({
      supersededDecisionId: updated?.id || oldDec.id,
      status: updated?.status || 'superseded',
      supersededBy: replacementId,
    });
  } catch (err) {
    timer.fail(err);
    return actionError(err, 'Provide a viewable decisionId and either newDecisionId or newTitle.');
  }
}
