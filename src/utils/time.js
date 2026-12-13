/**
 * @fileoverview ISO8601 time and relative window helpers.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Returns the current UTC timestamp in ISO8601 format.
 *
 * @returns {string}
 */
export function nowIso() {
  return new Date().toISOString();
}

/**
 * Returns an ISO8601 timestamp `days` days before `now`.
 *
 * @param {number} days
 * @param {Date} [now]
 * @returns {string}
 */
export function daysAgoIso(days, now = new Date()) {
  return new Date(now.getTime() - days * MS_PER_DAY).toISOString();
}

/**
 * Returns true if `isoDate` is within the last `days` days relative to `now`.
 *
 * @param {string | undefined | null} isoDate
 * @param {number} days
 * @param {Date} [now]
 * @returns {boolean}
 */
export function isWithinDays(isoDate, days, now = new Date()) {
  if (!isoDate) return false;
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return false;
  return now.getTime() - ts <= days * MS_PER_DAY;
}

/**
 * Parses an ISO string to epoch milliseconds, returning 0 on invalid input.
 *
 * @param {string | undefined | null} isoDate
 * @returns {number}
 */
export function toEpochMs(isoDate) {
  if (!isoDate) return 0;
  const ms = Date.parse(isoDate);
  return Number.isNaN(ms) ? 0 : ms;
}
