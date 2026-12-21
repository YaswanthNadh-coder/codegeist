import { describe, expect, it, vi, beforeEach } from 'vitest';

const kvsStore = new Map();
vi.mock('@forge/kvs', () => ({
  kvs: {
    get: async (k) => kvsStore.get(k),
    set: async (k, v) => {
      kvsStore.set(k, JSON.parse(JSON.stringify(v)));
    },
    delete: async (k) => {
      kvsStore.delete(k);
    },
    query: () => {
      let prefix = '';
      const q = {
        where: (_f, c) => {
          prefix = c?.value ?? '';
          return q;
        },
        limit: () => q,
        cursor: () => q,
        getMany: async () => ({
          results: [...kvsStore.entries()]
            .filter(([k]) => k.startsWith(prefix))
            .map(([key, value]) => ({ key, value })),
          nextCursor: undefined,
        }),
      };
      return q;
    },
  },
  WhereConditions: { beginsWith: (v) => ({ value: v }) },
}));

vi.mock('@forge/events', () => ({
  Queue: class {
    async push() {}
  },
  InvocationError: class {},
  InvocationErrorCode: {},
}));

describe('T0-5: per-source trigger health and connector activity', () => {
  beforeEach(() => {
    kvsStore.clear();
  });

  it('tracks lastSeenBySource independently of the 25-event ring buffer', async () => {
    const { getLastSeenBySource, listActivity, recordActivity } = await import(
      '../../src/store/activity.js'
    );

    await recordActivity({ type: 'confluence_page', outcome: 'created', source: '999' });
    for (let i = 0; i < 30; i += 1) {
      await recordActivity({ type: 'jira_comment', outcome: 'below_threshold', source: `PAY-${i}` });
    }

    const recent = await listActivity(25);
    expect(recent.some((e) => e.type === 'confluence_page')).toBe(false);

    const lastSeen = await getLastSeenBySource();
    expect(lastSeen.confluence_page).toBeTruthy();
    expect(lastSeen.jira_comment).toBeTruthy();
    expect(lastSeen.jira_issue).toBeNull();
    expect(lastSeen.confluence_comment).toBeNull();
  });

  it('records activity for onConnectionChange CREATED, UPDATED, and DELETED events', async () => {
    const { onConnectionChange } = await import('../../src/handlers/graph/onConnectionChange.js');
    const { listActivity } = await import('../../src/store/activity.js');

    await onConnectionChange({ action: 'CREATED', connectionId: 'conn-1' });
    await onConnectionChange({ action: 'UPDATED', connectionId: 'conn-1' });
    await onConnectionChange({ action: 'DELETED', connectionId: 'conn-1' });

    const events = await listActivity(10);
    const connEvents = events.filter((e) => e.type === 'graph_connection');
    expect(connEvents.map((e) => e.outcome)).toEqual(['deleted', 'updated', 'created']);
  });
});
