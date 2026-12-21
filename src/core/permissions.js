/**
 * @fileoverview Permission checks and project/space allow-list gates.
 * Always checks Jira/Confluence access via `asUser()` before returning decision data to callers.
 */

import { getPage } from '../integrations/confluence.js';
import { getIssue } from '../integrations/jira.js';

/**
 * Returns true if the Jira project is explicitly allow-listed in admin settings.
 * Default = empty allow-list -> returns false (deny by default).
 *
 * @param {string | undefined | null} projectKey
 * @param {import('../core/config.js').PrecedentConfig} config
 * @returns {boolean}
 */
export function isProjectAllowed(projectKey, config) {
  if (!projectKey || !config?.allowedProjects?.length) return false;
  return config.allowedProjects.includes(projectKey.trim().toUpperCase());
}

/**
 * Returns true if the Confluence space is explicitly allow-listed in admin settings.
 *
 * @param {string | undefined | null} spaceKey
 * @param {import('../core/config.js').PrecedentConfig} config
 * @returns {boolean}
 */
export function isSpaceAllowed(spaceKey, config) {
  if (!spaceKey) return false;
  const normalized = spaceKey.trim().toUpperCase();
  if (config?.allowedSpaces?.length) {
    return config.allowedSpaces.includes(normalized);
  }
  return false;
}

/**
 * Checks whether the current invoking user (`asUser()`) can view the given Jira issue.
 *
 * @param {string} issueKey
 * @returns {Promise<boolean>}
 */
export async function canUserViewIssue(issueKey) {
  if (!issueKey) return false;
  try {
    const issue = await getIssue(issueKey, { asUser: true });
    return Boolean(issue?.key);
  } catch {
    return false;
  }
}

/**
 * Checks whether the current invoking user (`asUser()`) can view the given Confluence page.
 *
 * @param {string} pageId
 * @returns {Promise<boolean>}
 */
export async function canUserViewPage(pageId) {
  if (!pageId) return false;
  try {
    const page = await getPage(pageId, { asUser: true });
    return Boolean(page?.id);
  } catch {
    return false;
  }
}

/**
 * Checks whether the current invoking user (`asUser()`) can view a single decision
 * based on its source Jira issue, Confluence page, or first related issue key.
 *
 * @param {import('../core/decisionModel.js').Decision | null | undefined} decision
 * @param {{
 *   issueChecks?: Map<string, Promise<boolean>>,
 *   pageChecks?: Map<string, Promise<boolean>>
 * }} [caches]
 * @returns {Promise<boolean>}
 */
export async function canUserViewDecision(decision, caches = {}) {
  if (!decision) return false;
  const issueChecks = caches.issueChecks || new Map();
  const pageChecks = caches.pageChecks || new Map();
  const src = decision.source || {};

  if (src.issueKey) {
    if (!issueChecks.has(src.issueKey)) {
      issueChecks.set(src.issueKey, canUserViewIssue(src.issueKey));
    }
    return Boolean(await issueChecks.get(src.issueKey));
  }
  if (src.pageId) {
    if (!pageChecks.has(src.pageId)) {
      pageChecks.set(src.pageId, canUserViewPage(src.pageId));
    }
    return Boolean(await pageChecks.get(src.pageId));
  }
  if (decision.relatedIssueKeys?.length) {
    const key = decision.relatedIssueKeys[0];
    if (!issueChecks.has(key)) {
      issueChecks.set(key, canUserViewIssue(key));
    }
    return Boolean(await issueChecks.get(key));
  }
  return true;
}

/**
 * Filters a list of decisions down to only those whose source Jira issue or Confluence page
 * the invoking user can actually view (`asUser()`). Caches per-call checks to avoid redundant API hits.
 *
 * @template {import('../core/decisionModel.js').Decision} T
 * @param {T[]} decisions
 * @returns {Promise<T[]>}
 */
export async function filterViewableDecisions(decisions) {
  if (!Array.isArray(decisions) || decisions.length === 0) return [];

  const caches = {
    issueChecks: new Map(),
    pageChecks: new Map(),
  };

  const results = await Promise.all(decisions.map((d) => canUserViewDecision(d, caches)));
  return decisions.filter((_d, idx) => Boolean(results[idx]));
}
