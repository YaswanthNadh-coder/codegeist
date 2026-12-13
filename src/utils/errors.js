/**
 * @fileoverview Typed error classes for transient vs permanent failures.
 */

/**
 * Error indicating a transient failure (rate-limit, 5xx, network) suitable for retry.
 */
export class TransientError extends Error {
  /**
   * @param {string} message
   * @param {number} [status]
   */
  constructor(message, status) {
    super(message);
    this.name = 'TransientError';
    this.status = status;
  }
}

/**
 * Error indicating the calling user lacks permission to access a resource.
 */
export class PermissionError extends Error {
  /**
   * @param {string} message
   */
  constructor(message) {
    super(message);
    this.name = 'PermissionError';
  }
}

/**
 * Error indicating invalid caller input or schema violation.
 */
export class ValidationError extends Error {
  /**
   * @param {string} message
   */
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

/**
 * Returns true if an error or HTTP status code represents a transient condition.
 *
 * @param {unknown} err
 * @returns {boolean}
 */
export function isTransientError(err) {
  if (err instanceof TransientError) return true;
  const status = /** @type {{ status?: number, statusCode?: number }} */ (err)?.status ??
    /** @type {{ statusCode?: number }} */ (err)?.statusCode;
  return status === 429 || (typeof status === 'number' && status >= 500 && status < 600);
}
