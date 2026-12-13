/**
 * @fileoverview Bounded retry helper for transient API errors.
 */

import { isTransientError } from './errors.js';

/**
 * Retries `fn` with exponential backoff when `isTransientError(err)` holds.
 *
 * @template T
 * @param {() => Promise<T>} fn
 * @param {{ retries?: number, baseDelayMs?: number }} [options]
 * @returns {Promise<T>}
 */
export async function withRetry(fn, { retries = 2, baseDelayMs = 200 } = {}) {
  let attempt = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= retries || !isTransientError(err)) {
        throw err;
      }
      const delay = baseDelayMs * 2 ** attempt;
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
