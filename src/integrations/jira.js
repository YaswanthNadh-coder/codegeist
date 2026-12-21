/**
 * @fileoverview Jira Cloud REST API v3 client wrappers using `@forge/api` (`asUser` / `asApp`).
 */

import { asApp as forgeAsApp, asUser as forgeAsUser, route } from '@forge/api';
import { adfToText, textToAdf } from '../utils/adf.js';
import { TransientError } from '../utils/errors.js';

/**
 * Throws `TransientError` for 429/5xx, returns `null` for 403/404 when `allowMissing` is true.
 *
 * @param {import('@forge/api').APIResponse} res
 * @param {{ allowMissing?: boolean, context?: string }} [options]
 */
async function handleResponse(res, { allowMissing = false, context = 'Jira API' } = {}) {
  if (res.ok) {
    return res.status === 204 ? null : res.json();
  }
  if (allowMissing && (res.status === 403 || res.status === 404)) {
    return null;
  }
  const bodyText = await res.text().catch(() => '');
  if (res.status === 429 || res.status >= 500) {
    throw new TransientError(`${context} returned ${res.status}: ${bodyText}`, res.status);
  }
  const err = new Error(`${context} returned ${res.status}: ${bodyText}`);
  /** @type {any} */ (err).status = res.status;
  throw err;
}

/**
 * Picks `asUser()` or `asApp()` client.
 *
 * @param {boolean} useUser
 */
function client(useUser) {
  return useUser ? forgeAsUser() : forgeAsApp();
}

/**
 * Fetches Jira site baseUrl via `/rest/api/3/serverInfo` (cached per invocation).
 *
 * @returns {Promise<string>}
 */
let cachedBaseUrl = '';
export async function getSiteBaseUrl() {
  if (cachedBaseUrl) return cachedBaseUrl;
  const res = await forgeAsApp().requestJira(route`/rest/api/3/serverInfo`);
  const data = await handleResponse(res, { allowMissing: true, context: 'getSiteBaseUrl' });
  cachedBaseUrl = typeof data?.baseUrl === 'string' ? data.baseUrl.replace(/\/$/, '') : '';
  return cachedBaseUrl;
}

/**
 * Fetches a Jira issue by key, optionally with changelog.
 * Returns `null` if caller cannot view the issue (403/404).
 *
 * @param {string} issueKey
 * @param {{ asUser?: boolean, expandChangelog?: boolean }} [options]
 */
export async function getIssue(issueKey, { asUser = true, expandChangelog = false } = {}) {
  if (!issueKey) return null;
  const fields =
    'summary,description,status,components,labels,issuelinks,project,issuetype,priority,resolution,updated,created,reporter,assignee';
  const req = expandChangelog
    ? route`/rest/api/3/issue/${issueKey}?fields=${fields}&expand=changelog`
    : route`/rest/api/3/issue/${issueKey}?fields=${fields}`;
  const res = await client(asUser).requestJira(req);
  return handleResponse(res, { allowMissing: true, context: `getIssue(${issueKey})` });
}

/**
 * Executes an enhanced Jira JQL search via `POST /rest/api/3/search/jql`.
 *
 * @param {string} jql
 * @param {{
 *   asUser?: boolean,
 *   maxResults?: number,
 *   fields?: string[]
 * }} [options]
 */
export async function searchJql(
  jql,
  {
    asUser = true,
    maxResults = 15,
    fields = [
      'summary',
      'status',
      'issuetype',
      'priority',
      'resolution',
      'components',
      'labels',
      'updated',
      'created',
      'assignee',
      'reporter',
    ],
  } = {}
) {
  const res = await client(asUser).requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      jql,
      maxResults,
      fields,
    }),
  });
  const data = await handleResponse(res, { allowMissing: true, context: 'searchJql' });
  return Array.isArray(data?.issues) ? data.issues : [];
}

/**
 * Fetches comments on a Jira issue (newest first).
 *
 * @param {string} issueKey
 * @param {{ asUser?: boolean, maxResults?: number }} [options]
 */
export async function getIssueComments(issueKey, { asUser = true, maxResults = 50 } = {}) {
  if (!issueKey) return [];
  const res = await client(asUser).requestJira(
    route`/rest/api/3/issue/${issueKey}/comment?orderBy=-created&maxResults=${maxResults}`
  );
  const data = await handleResponse(res, { allowMissing: true, context: `getComments(${issueKey})` });
  return Array.isArray(data?.comments) ? data.comments : [];
}

/**
 * Fetches a single Jira issue comment by ID as app.
 *
 * @param {string} issueKey
 * @param {string} commentId
 */
export async function getIssueComment(issueKey, commentId) {
  const res = await forgeAsApp().requestJira(
    route`/rest/api/3/issue/${issueKey}/comment/${commentId}`
  );
  return handleResponse(res, {
    allowMissing: true,
    context: `getIssueComment(${issueKey},${commentId})`,
  });
}

/**
 * Posts a plain-text comment (wrapped in ADF) onto a Jira issue as the app.
 *
 * @param {string} issueKey
 * @param {string} text
 */
export async function addIssueComment(issueKey, text) {
  const res = await forgeAsApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ body: textToAdf(text) }),
  });
  return handleResponse(res, { context: `addIssueComment(${issueKey})` });
}

/**
 * Lists Jira projects visible to the caller (or app) for admin configuration.
 *
 * @param {{ asUser?: boolean }} [options]
 * @returns {Promise<Array<{ key: string, name: string, id: string }>>}
 */
export async function listProjects({ asUser = true } = {}) {
  const res = await client(asUser).requestJira(route`/rest/api/3/project/search?maxResults=100`);
  const data = await handleResponse(res, { allowMissing: true, context: 'listProjects' });
  const values = Array.isArray(data?.values) ? data.values : [];
  return values.map((p) => ({
    id: String(p.id),
    key: String(p.key),
    name: String(p.name),
  }));
}

const userDisplayNameCache = new Map();

/**
 * Resolves Atlassian `accountId`s to human-readable `displayName`s via
 * `GET /rest/api/3/user/bulk`, cached per invocation and chunked at <=50 IDs.
 * Degrades gracefully on permission errors or transient failures.
 *
 * @param {string[]} accountIds
 * @returns {Promise<Map<string, string>>}
 */
export async function getUserDisplayNames(accountIds) {
  const result = new Map();
  const unique = [...new Set((accountIds || []).map((id) => String(id || '').trim()).filter(Boolean))];
  const toFetch = [];

  for (const id of unique) {
    if (userDisplayNameCache.has(id)) {
      result.set(id, userDisplayNameCache.get(id));
    } else {
      toFetch.push(id);
    }
  }

  for (let i = 0; i < toFetch.length; i += 50) {
    const chunk = toFetch.slice(i, i + 50);
    const params = new URLSearchParams();
    for (const id of chunk) params.append('accountId', id);
    params.set('maxResults', String(chunk.length));

    try {
      const res = await forgeAsUser().requestJira(route`/rest/api/3/user/bulk?${params}`);
      const data = await handleResponse(res, { allowMissing: true, context: 'getUserDisplayNames' });
      for (const user of data?.values || []) {
        if (user?.accountId && user?.displayName) {
          userDisplayNameCache.set(user.accountId, user.displayName);
          result.set(user.accountId, user.displayName);
        }
      }
    } catch {
      // Non-fatal: callers fall back to "Unknown user"
    }
  }

  return result;
}

/**
 * Extracts normalized issue metadata from a Jira REST v3 issue payload.
 *
 * @param {any} rawIssue
 * @param {string} [siteUrl]
 */
export function normalizeJiraIssue(rawIssue, siteUrl = '') {
  const f = rawIssue?.fields || {};
  const linkedIssueKeys = (f.issuelinks || [])
    .map((link) => link?.outwardIssue?.key || link?.inwardIssue?.key)
    .filter(Boolean);

  return {
    key: rawIssue?.key || '',
    projectKey: f.project?.key || (rawIssue?.key ? rawIssue.key.split('-')[0] : ''),
    summary: f.summary || '',
    description: adfToText(f.description),
    status: f.status?.name || '',
    issueType: f.issuetype?.name || '',
    priority: f.priority?.name || '',
    resolution: f.resolution?.name || '',
    components: (f.components || []).map((c) => c.name).filter(Boolean),
    labels: Array.isArray(f.labels) ? f.labels : [],
    linkedIssueKeys,
    assignee: f.assignee
      ? { accountId: f.assignee.accountId, displayName: f.assignee.displayName }
      : null,
    reporter: f.reporter
      ? { accountId: f.reporter.accountId, displayName: f.reporter.displayName }
      : null,
    updated: f.updated || '',
    created: f.created || '',
    url: siteUrl && rawIssue?.key ? `${siteUrl}/browse/${rawIssue.key}` : '',
  };
}
