/**
 * @fileoverview Optional Teamwork Graph query consumer via `@forge/api` `requestTeamworkGraph`.
 * Degrades gracefully when Teamwork Graph read scopes or query keys are unavailable.
 */

import { asUser } from '@forge/api';
import { logWarn } from '../utils/logger.js';

/**
 * Checks if Teamwork Graph GraphQL endpoint is reachable for the current user.
 * Never throws; returns `{ available: false, reason }` on permission/EAP failure.
 *
 * @returns {Promise<{ available: boolean, data?: unknown, reason?: string }>}
 */
export async function probeTeamworkGraph() {
  try {
    const res = await asUser().requestTeamworkGraph(`
      query {
        echo(myString: "precedent-ok")
      }
    `);
    if (!res.ok) {
      return { available: false, reason: `HTTP ${res.status}` };
    }
    const json = await res.json();
    return { available: true, data: json?.data };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logWarn('twg.query.unavailable', { outcome: 'degraded', reason: msg });
    return { available: false, reason: msg };
  }
}
