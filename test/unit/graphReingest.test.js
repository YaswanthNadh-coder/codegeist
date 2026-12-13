import { describe, it, expect, vi } from 'vitest';

const store = new Map();
vi.mock('@forge/kvs', () => ({
  kvs: {
    get: async (k) => store.get(k),
    set: async (k, v) => {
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
      const q = {
        where: (_f, c) => {
          prefix = c?.value ?? '';
          return q;
        },
        limit: () => q,
        cursor: () => q,
        getMany: async () => ({
          results: [...store.entries()]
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

const pushed = [];
vi.mock('@forge/events', () => ({
  Queue: class {
    async push(c) {
      pushed.push(...c);
    }
  },
  InvocationError: class {},
  InvocationErrorCode: {},
}));

vi.mock('@forge/teamwork-graph', () => ({
  graph: {
    setObjects: async () => ({ success: true, results: { rejected: [] } }),
  },
}));

vi.mock('../../src/integrations/jira.js', () => ({
  getSiteBaseUrl: async () => 'https://x.atlassian.net',
}));

describe('regression: ingestion must not retrigger itself', () => {
  it('reconcile does not re-queue an already-ingested, unchanged decision', async () => {
    const { createOrMergeDecision, getDecision } = await import('../../src/store/decisions.js');
    const { saveConfig } = await import('../../src/core/config.js');
    const { setConnectionId } = await import('../../src/store/ingestState.js');
    const { graphIngestConsumer } = await import(
      '../../src/handlers/async/graphIngestConsumer.js'
    );
    const { reconcileScheduled } = await import('../../src/handlers/async/reconcileScheduled.js');

    await saveConfig({ allowedProjects: ['PAY'], graphIngestion: true });
    await setConnectionId('conn-1');
    const { decision } = await createOrMergeDecision({
      title: 'Use Postgres',
      summary: 'Use Postgres not DynamoDB',
      status: 'accepted',
      source: { type: 'manual', issueKey: 'PAY-1', url: 'https://x.atlassian.net/browse/PAY-1' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-1'],
      confidence: 1,
      detection: 'manual',
    });

    await graphIngestConsumer({ body: { decisionIds: [decision.id], operationType: 'NORMAL' } });
    const after = await getDecision(decision.id);
    expect(after.seq).toBe(decision.seq);
    expect(after.graph).toMatchObject({ ingested: true, lastSeq: decision.seq });

    pushed.length = 0;
    await reconcileScheduled();
    expect(pushed.length).toBe(0);
  });
});
