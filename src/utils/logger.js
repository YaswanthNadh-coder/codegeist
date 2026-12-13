/**
 * @fileoverview Structured JSON-line logger with PII redaction.
 * Emits `{ evt, projectKey, decisionId, ms, outcome, ... }` lines.
 */

import { sanitizeLogFields } from '../core/sanitize.js';

/**
 * Emits a structured JSON log line to stdout/stderr.
 *
 * @param {'info' | 'warn' | 'error'} level
 * @param {string} evt
 * @param {Record<string, unknown>} [fields]
 */
function emit(level, evt, fields = {}) {
  const payload = {
    ts: new Date().toISOString(),
    level,
    evt,
    ...sanitizeLogFields(fields),
  };
  const line = JSON.stringify(payload);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

/**
 * Logs a normal operational event.
 *
 * @param {string} evt
 * @param {Record<string, unknown>} [fields]
 */
export function logEvent(evt, fields = {}) {
  emit('info', evt, fields);
}

/**
 * Logs a warning event.
 *
 * @param {string} evt
 * @param {Record<string, unknown>} [fields]
 */
export function logWarn(evt, fields = {}) {
  emit('warn', evt, fields);
}

/**
 * Logs an error event without exposing secrets or PII.
 *
 * @param {string} evt
 * @param {unknown} err
 * @param {Record<string, unknown>} [fields]
 */
export function logError(evt, err, fields = {}) {
  const errorMessage = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  emit('error', evt, {
    ...fields,
    outcome: fields.outcome || 'error',
    error: errorMessage,
  });
}

/**
 * Creates a latency timer for an operational event.
 *
 * @param {string} evt
 * @param {Record<string, unknown>} [baseFields]
 * @returns {{ done: (extra?: Record<string, unknown>) => void, fail: (err: unknown, extra?: Record<string, unknown>) => void }}
 */
export function createTimer(evt, baseFields = {}) {
  const start = Date.now();
  return {
    done(extra = {}) {
      logEvent(evt, {
        ...baseFields,
        ...extra,
        ms: Date.now() - start,
        outcome: extra.outcome || 'ok',
      });
    },
    fail(err, extra = {}) {
      logError(evt, err, {
        ...baseFields,
        ...extra,
        ms: Date.now() - start,
        outcome: extra.outcome || 'error',
      });
    },
  };
}
