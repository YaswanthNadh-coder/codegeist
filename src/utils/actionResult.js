/**
 * @fileoverview Shared output hygiene helpers for Rovo Agent and MCP actions.
 * Enforces <=50 KB JSON responses and safe `{ error, hint }` payloads without stack traces.
 */

import { sanitizeText } from '../core/sanitize.js';

const DEFAULT_MAX_BYTES = 50000;

/**
 * Formats an action error without exposing stack traces.
 *
 * @param {unknown} err
 * @param {string} hint
 * @returns {{ error: string, hint: string }}
 */
export function actionError(err, hint = 'Check input arguments and your Jira/Confluence permissions.') {
  const raw = err instanceof Error ? err.message.split('\n')[0] : String(err ?? 'Action failed.');
  return {
    error: sanitizeText(raw, 220) || 'Action failed.',
    hint,
  };
}

/**
 * Trims array properties on an action result object until serialized UTF-8 byte length
 * fits within `maxBytes`, setting `truncated: true` if anything was dropped.
 *
 * @template {Record<string, any>} T
 * @param {T} result
 * @param {number} [maxBytes=50000]
 * @returns {T & { truncated?: boolean }}
 */
export function capActionResult(result, maxBytes = DEFAULT_MAX_BYTES) {
  if (!result || typeof result !== 'object') return result;
  const serializedLen = (val) => Buffer.byteLength(JSON.stringify(val), 'utf8');
  if (serializedLen(result) <= maxBytes) return result;

  const clone = JSON.parse(JSON.stringify(result));
  clone.truncated = true;

  // Iteratively trim the longest top-level array until within maxBytes
  for (let guard = 0; guard < 200 && serializedLen(clone) > maxBytes; guard += 1) {
    let longestKey = '';
    let longestLen = 0;
    for (const [k, v] of Object.entries(clone)) {
      if (Array.isArray(v) && v.length > longestLen) {
        longestKey = k;
        longestLen = v.length;
      }
    }
    if (!longestKey || longestLen === 0) break;
    const drop = Math.max(1, Math.ceil(longestLen * 0.25));
    clone[longestKey] = clone[longestKey].slice(0, longestLen - drop);
  }
  return clone;
}
