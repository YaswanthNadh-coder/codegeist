import { describe, it, expect, vi, beforeEach } from 'vitest';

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

const setObjectsSpy = vi.fn(async () => ({ success: true, results: { rejected: [] } }));
vi.mock('@forge/teamwork-graph', () => ({
  graph: {
    setObjects: (...args) => setObjectsSpy(...args),
  },
}));

vi.mock('../../src/integrations/jira.js', () => ({
  getSiteBaseUrl: async () => 'https://x.atlassian.net',
}));

describe('regression: ingestion must not retrigger itself & skips proposed', () => {
  beforeEach(() => {
    store.clear();
    pushed.length = 0;
    setObjectsSpy.mockClear();
  });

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

  it('ingests only accepted decisions and skips proposed ones', async () => {
    const { createOrMergeDecision } = await import('../../src/store/decisions.js');
    const { saveConfig } = await import('../../src/core/config.js');
    const { setConnectionId } = await import('../../src/store/ingestState.js');
    const { graphIngestConsumer } = await import(
      '../../src/handlers/async/graphIngestConsumer.js'
    );

    await saveConfig({ allowedProjects: ['PAY'], graphIngestion: true });
    await setConnectionId('conn-1');
    const { decision: accepted } = await createOrMergeDecision({
      title: 'Use Postgres',
      summary: 'Use Postgres not DynamoDB',
      status: 'accepted',
      source: { type: 'manual', issueKey: 'PAY-1', url: 'https://x.atlassian.net/browse/PAY-1' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-1'],
      confidence: 1,
      detection: 'manual',
    });
    const { decision: proposed } = await createOrMergeDecision({
      title: 'Maybe use Redis',
      summary: 'Heuristic low-confidence proposal',
      status: 'proposed',
      source: { type: 'jira-comment', issueKey: 'PAY-2', commentId: 'c-2', url: 'https://x.atlassian.net/browse/PAY-2' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-2'],
      confidence: 0.55,
      detection: 'heuristic',
    });

    await graphIngestConsumer({
      body: { decisionIds: [accepted.id, proposed.id], operationType: 'NORMAL' },
    });

    expect(setObjectsSpy).toHaveBeenCalledTimes(1);
    const sentIds = setObjectsSpy.mock.calls[0][0].objects.map((o) => o.id);
    expect(sentIds).toEqual([`precedent:decision:${accepted.id}`]);
  });
});
