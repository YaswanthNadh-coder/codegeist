/**
 * @fileoverview Confluence Cloud REST API v2 wrappers using `@forge/api`.
 */

import { asApp as forgeAsApp, asUser as forgeAsUser, route } from '@forge/api';
import { adfToText, confluenceStorageToText } from '../utils/adf.js';
import { TransientError } from '../utils/errors.js';

/**
 * @param {import('@forge/api').APIResponse} res
 * @param {{ allowMissing?: boolean, context?: string }} [options]
 */
async function handleResponse(res, { allowMissing = false, context = 'Confluence API' } = {}) {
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
 * Fetches a Confluence page by ID (storage format) and extracts plain text.
 *
 * @param {string} pageId
 * @param {{ asUser?: boolean }} [options]
 */
export async function getPage(pageId, { asUser = false } = {}) {
  if (!pageId) return null;
  const client = asUser ? forgeAsUser() : forgeAsApp();
  const res = await client.requestConfluence(
    route`/wiki/api/v2/pages/${pageId}?body-format=storage`
  );
  const page = await handleResponse(res, { allowMissing: true, context: `getPage(${pageId})` });
  if (!page) return null;

  const storageVal = page.body?.storage?.value || '';
  const adfVal = page.body?.atlas_doc_format?.value;
  let text = '';
  if (storageVal) {
    text = confluenceStorageToText(storageVal);
  } else if (adfVal) {
    try {
      const parsed = typeof adfVal === 'string' ? JSON.parse(adfVal) : adfVal;
      text = adfToText(parsed);
    } catch {
      text = '';
    }
  }

  return {
    id: String(page.id),
    title: page.title || '',
    spaceId: page.spaceId ? String(page.spaceId) : '',
    authorId: page.authorId ? String(page.authorId) : '',
    text,
    webUrl: page._links?.webui ? `/wiki${page._links.webui}` : '',
    createdAt: page.createdAt || '',
    versionNumber: page.version?.number || 1,
  };
}

/**
 * Fetches a Confluence space by ID to resolve its `key`.
 *
 * @param {string} spaceId
 * @param {{ asUser?: boolean }} [options]
 */
export async function getSpace(spaceId, { asUser = false } = {}) {
  if (!spaceId) return null;
  const client = asUser ? forgeAsUser() : forgeAsApp();
  const res = await client.requestConfluence(route`/wiki/api/v2/spaces/${spaceId}`);
  return handleResponse(res, { allowMissing: true, context: `getSpace(${spaceId})` });
}

/**
 * Lists Confluence spaces visible to the caller for admin allow-list setup.
 *
 * @param {{ asUser?: boolean }} [options]
 * @returns {Promise<Array<{ id: string, key: string, name: string }>>}
 */
export async function listSpaces({ asUser = true } = {}) {
  const client = asUser ? forgeAsUser() : forgeAsApp();
  const res = await client.requestConfluence(route`/wiki/api/v2/spaces?limit=100`);
  const data = await handleResponse(res, { allowMissing: true, context: 'listSpaces' });
  return (data?.results || []).map((s) => ({
    id: String(s.id),
    key: String(s.key),
    name: String(s.name),
  }));
}

/**
 * Fetches a Confluence footer comment by ID.
 *
 * @param {string} commentId
 * @param {{ asUser?: boolean }} [options]
 */
export async function getFooterComment(commentId, { asUser = false } = {}) {
  if (!commentId) return null;
  const client = asUser ? forgeAsUser() : forgeAsApp();
  const res = await client.requestConfluence(
    route`/wiki/api/v2/footer-comments/${commentId}?body-format=storage`
  );
  const comment = await handleResponse(res, {
    allowMissing: true,
    context: `getFooterComment(${commentId})`,
  });
  if (!comment) return null;
  const storageVal = comment.body?.storage?.value || '';
  return {
    id: String(comment.id),
    pageId: comment.pageId ? String(comment.pageId) : '',
    text: confluenceStorageToText(storageVal),
    authorId: comment.version?.authorId || '',
    createdAt: comment.version?.createdAt || '',
    webUrl: comment._links?.webui ? `/wiki${comment._links.webui}` : '',
  };
}
