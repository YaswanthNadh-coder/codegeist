/**
 * @fileoverview Admin configuration defaults, validation, and Forge KVS persistence.
 */

import { kvs } from '@forge/kvs';
import { nowIso } from '../utils/time.js';

export const CONFIG_KEY = 'precedent:config:v1';

/**
 * @typedef {Object} PrecedentConfig
 * @property {string[]} allowedProjects
 * @property {string[]} allowedSpaces
 * @property {boolean} graphIngestion
 * @property {boolean} autoCommentOnConflict
 * @property {number} confidenceThreshold
 * @property {string} [updatedAt]
 */

/** @returns {PrecedentConfig} */
export function getDefaultConfig() {
  return {
    allowedProjects: [],
    allowedSpaces: [],
    graphIngestion: true,
    autoCommentOnConflict: false,
    confidenceThreshold: 0.42,
  };
}

/**
 * Normalizes a config object against defaults and bounds.
 *
 * @param {Partial<PrecedentConfig> | null | undefined} raw
 * @returns {PrecedentConfig}
 */
export function normalizeConfig(raw) {
  const defaults = getDefaultConfig();
  if (!raw || typeof raw !== 'object') return defaults;

  const allowedProjects = Array.isArray(raw.allowedProjects)
    ? [...new Set(raw.allowedProjects.map((p) => String(p).trim().toUpperCase()).filter(Boolean))]
    : defaults.allowedProjects;

  const allowedSpaces = Array.isArray(raw.allowedSpaces)
    ? [...new Set(raw.allowedSpaces.map((s) => String(s).trim().toUpperCase()).filter(Boolean))]
    : defaults.allowedSpaces;

  const thresholdNum = Number(raw.confidenceThreshold);
  const confidenceThreshold =
    Number.isFinite(thresholdNum) && thresholdNum >= 0.2 && thresholdNum <= 0.95
      ? Number(thresholdNum.toFixed(2))
      : defaults.confidenceThreshold;

  return {
    allowedProjects,
    allowedSpaces,
    graphIngestion:
      typeof raw.graphIngestion === 'boolean' ? raw.graphIngestion : defaults.graphIngestion,
    autoCommentOnConflict:
      typeof raw.autoCommentOnConflict === 'boolean'
        ? raw.autoCommentOnConflict
        : defaults.autoCommentOnConflict,
    confidenceThreshold,
    ...(raw.updatedAt ? { updatedAt: raw.updatedAt } : {}),
  };
}

/**
 * Loads the persisted Precedent configuration from Forge KVS.
 *
 * @returns {Promise<PrecedentConfig>}
 */
export async function loadConfig() {
  const stored = await kvs.get(CONFIG_KEY);
  return normalizeConfig(/** @type {Partial<PrecedentConfig> | undefined} */ (stored));
}

/**
 * Saves the normalized Precedent configuration to Forge KVS.
 *
 * @param {Partial<PrecedentConfig>} patch
 * @returns {Promise<PrecedentConfig>}
 */
export async function saveConfig(patch) {
  const current = await loadConfig();
  const next = normalizeConfig({
    ...current,
    ...patch,
    updatedAt: nowIso(),
  });
  await kvs.set(CONFIG_KEY, next);
  return next;
}
