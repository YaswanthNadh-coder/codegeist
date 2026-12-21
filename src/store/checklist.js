/**
 * @fileoverview KVS persistence for manual setup checklist toggles (`precedent:checklist:v1`).
 */

import { kvs } from '@forge/kvs';

export const CHECKLIST_KEY = 'precedent:checklist:v1';
const ALLOWED_FLAGS = new Set(['mcpEnabled', 'agentTried']);

/**
 * Loads persisted manual checklist completion flags.
 *
 * @returns {Promise<{ mcpEnabled: boolean, agentTried: boolean }>}
 */
export async function getChecklistFlags() {
  const stored = /** @type {Record<string, unknown> | undefined} */ (await kvs.get(CHECKLIST_KEY));
  return {
    mcpEnabled: Boolean(stored?.mcpEnabled),
    agentTried: Boolean(stored?.agentTried),
  };
}

/**
 * Updates one manual checklist flag (`mcpEnabled` or `agentTried`).
 *
 * @param {string} key
 * @param {boolean} value
 * @returns {Promise<{ mcpEnabled: boolean, agentTried: boolean }>}
 */
export async function setChecklistFlag(key, value) {
  if (!ALLOWED_FLAGS.has(key)) {
    throw new Error(`Unsupported checklist flag: ${key}`);
  }
  const current = await getChecklistFlags();
  const next = { ...current, [key]: Boolean(value) };
  await kvs.set(CHECKLIST_KEY, next);
  return next;
}
