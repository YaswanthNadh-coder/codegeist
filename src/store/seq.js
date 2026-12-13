/**
 * @fileoverview Monotonic sequence counter in Forge KVS for graph `updateSequenceNumber`.
 */

import { kvs } from '@forge/kvs';

const SEQ_KEY = 'precedent:seq:v1';

/**
 * Returns the next monotonically increasing integer sequence number.
 *
 * @returns {Promise<number>}
 */
export async function nextSeq() {
  const current = await kvs.get(SEQ_KEY);
  const next = typeof current === 'number' && Number.isFinite(current) ? current + 1 : 1;
  await kvs.set(SEQ_KEY, next);
  return next;
}
