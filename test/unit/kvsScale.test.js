import { describe, it, expect, vi, beforeEach } from 'vitest';

const store = new Map();
let simulateLostUpdateOnce = false;

vi.mock('@forge/kvs', () => ({
  kvs: {
    get: async (k) => store.get(k),
    set: async (k, v) => {
      if (simulateLostUpdateOnce && k.startsWith('idx:')) {
        simulateLostUpdateOnce = false;
        // Simulate a concurrent writer overwriting the index without our new ID
        store.set(k, ['concurrent-other-id']);
        return;
      }
      store.set(k, JSON.parse(JSON.stringify(v)));
    },
    delete: async (k) => {
      store.delete(k);
    },
    batchGet: async (keys) => ({
      successfulKeys: keys
        .map((item) => (typeof item === 'string' ? item : item?.key))
        .filter((k) => store.has(k))
        .map((k) => ({ key: k, value: store.get(k) })),
      failedKeys: [],
    }),
    query: () => {
      let prefix = '';
      let lim = 100;
      let cur = 0;
      const q = {
        where: (_f, c) => {
          prefix = c?.value ?? '';
          return q;
        },
        limit: (n) => {
          lim = n;
          return q;
        },
        cursor: (c) => {
          cur = Number(c || 0);
          return q;
        },
        getMany: async () => {
          const matches = [...store.entries()]
            .filter(([k]) => k.startsWith(prefix))
            .map(([key, value]) => ({ key, value }));
          const slice = matches.slice(cur, cur + lim);
          const next = cur + lim < matches.length ? String(cur + lim) : undefined;
          return { results: slice, nextCursor: next };
        },
      };
      return q;
    },
  },
  WhereConditions: { beginsWith: (v) => ({ value: v }) },
}));

vi.mock('../../src/integrations/jira.js', () => ({
  listProjects: async () => [],
}));

vi.mock('../../src/integrations/confluence.js', () => ({
  listSpaces: async () => [],
}));

describe('F9: KVS index retry and visible scan truncation', () => {
  beforeEach(() => {
    store.clear();
    simulateLostUpdateOnce = false;
  });

  it('retries addToIndex when a concurrent write drops the new ID', async () => {
    const { addToIndex } = await import('../../src/store/decisions.js');
    store.set('idx:proj:PAY', ['existing-1']);
    simulateLostUpdateOnce = true;

    await addToIndex('idx:proj:PAY', 'new-id-2');
    const finalList = store.get('idx:proj:PAY');
    expect(finalList).toContain('concurrent-other-id');
    expect(finalList).toContain('new-id-2');
  });

  it('reports truncated=true in listAllDecisionsWithMeta and adminResolver when cap is hit', async () => {
    const { listAllDecisionsWithMeta } = await import('../../src/store/decisions.js');
    const { adminResolver } = await import('../../src/handlers/resolvers/adminResolver.js');

    for (let i = 0; i < 505; i += 1) {
      store.set(`decision:d-${i}`, {
        id: `d-${i}`,
        seq: i + 1,
        title: `Decision ${i}`,
        summary: 'Summary',
        status: 'accepted',
        decidedAt: '2026-12-01T00:00:00.000Z',
        scope: { projectKey: 'PAY' },
        source: { type: 'manual', url: '' },
      });
    }

    const meta = await listAllDecisionsWithMeta({ maxItems: 500 });
    expect(meta.decisions).toHaveLength(500);
    expect(meta.truncated).toBe(true);

    const adminState = await adminResolver({
      call: { functionKey: 'getAdminState', payload: {} },
      context: {},
    });
    expect(adminState.decisionsTruncated).toBe(true);
    expect(adminState.totalDecisions).toBe(500);
  });
});
