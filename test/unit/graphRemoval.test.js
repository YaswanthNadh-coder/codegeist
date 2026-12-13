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
const deleteObjectsSpy = vi.fn(async () => ({ success: true }));
vi.mock('@forge/teamwork-graph', () => ({
  graph: {
    setObjects: (...args) => setObjectsSpy(...args),
    deleteObjectsByExternalId: (...args) => deleteObjectsSpy(...args),
  },
}));

vi.mock('../../src/integrations/jira.js', () => ({
  getSiteBaseUrl: async () => 'https://x.atlassian.net',
}));

describe('F5: Teamwork Graph deletion on ineligibility and connector delete', () => {
  beforeEach(() => {
    store.clear();
    pushed.length = 0;
    setObjectsSpy.mockClear();
    deleteObjectsSpy.mockClear();
    deleteObjectsSpy.mockImplementation(async () => ({ success: true }));
  });

  it('deletes previously ingested decision when dismissed and clears ingested flag', async () => {
    const { createOrMergeDecision, getDecision, updateDecision } = await import(
      '../../src/store/decisions.js'
    );
    const { saveConfig } = await import('../../src/core/config.js');
    const { setConnectionId } = await import('../../src/store/ingestState.js');
    const { graphIngestConsumer } = await import(
      '../../src/handlers/async/graphIngestConsumer.js'
    );

    await saveConfig({ allowedProjects: ['PAY'], graphIngestion: true });
    await setConnectionId('conn-1');

    const { decision } = await createOrMergeDecision({
      title: 'Use Postgres',
      summary: 'Use Postgres for ledger',
      status: 'accepted',
      source: { type: 'manual', issueKey: 'PAY-1', url: 'https://x.atlassian.net/browse/PAY-1' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-1'],
      confidence: 1,
      detection: 'manual',
    });

    await graphIngestConsumer({ body: { decisionIds: [decision.id], operationType: 'NORMAL' } });
    expect((await getDecision(decision.id)).graph.ingested).toBe(true);

    await updateDecision(decision.id, { status: 'dismissed' });
    await graphIngestConsumer({ body: { decisionIds: [decision.id], operationType: 'NORMAL' } });

    expect(deleteObjectsSpy).toHaveBeenCalledTimes(1);
    expect(deleteObjectsSpy).toHaveBeenCalledWith({
      objectType: 'atlassian:document',
      externalIds: [`precedent:decision:${decision.id}`],
      connectionId: 'conn-1',
    });
    expect((await getDecision(decision.id)).graph.ingested).toBe(false);
  });

  it('still deletes when graphIngestion is turned off without calling setObjects', async () => {
    const { createOrMergeDecision, getDecision } = await import('../../src/store/decisions.js');
    const { saveConfig } = await import('../../src/core/config.js');
    const { setConnectionId } = await import('../../src/store/ingestState.js');
    const { graphIngestConsumer } = await import(
      '../../src/handlers/async/graphIngestConsumer.js'
    );

    await saveConfig({ allowedProjects: ['PAY'], graphIngestion: true });
    await setConnectionId('conn-1');

    const { decision } = await createOrMergeDecision({
      title: 'Use Zod',
      summary: 'Validate payloads with Zod',
      status: 'accepted',
      source: { type: 'manual', issueKey: 'PAY-2', url: 'https://x.atlassian.net/browse/PAY-2' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-2'],
      confidence: 1,
      detection: 'manual',
    });

    await graphIngestConsumer({ body: { decisionIds: [decision.id], operationType: 'NORMAL' } });
    setObjectsSpy.mockClear();

    await saveConfig({ allowedProjects: ['PAY'], graphIngestion: false });
    await graphIngestConsumer({ body: { decisionIds: [decision.id], operationType: 'NORMAL' } });

    expect(setObjectsSpy).not.toHaveBeenCalled();
    expect(deleteObjectsSpy).toHaveBeenCalledTimes(1);
    expect((await getDecision(decision.id)).graph.ingested).toBe(false);
  });

  it('keeps decision pending and ingested=true when deletion fails', async () => {
    const { createOrMergeDecision, getDecision } = await import('../../src/store/decisions.js');
    const { saveConfig } = await import('../../src/core/config.js');
    const { getIngestState, setConnectionId } = await import('../../src/store/ingestState.js');
    const { graphIngestConsumer } = await import(
      '../../src/handlers/async/graphIngestConsumer.js'
    );

    await saveConfig({ allowedProjects: ['PAY'], graphIngestion: true });
    await setConnectionId('conn-1');

    const { decision } = await createOrMergeDecision({
      title: 'Use Redis',
      summary: 'Use Redis Streams',
      status: 'accepted',
      source: { type: 'manual', issueKey: 'PAY-3', url: 'https://x.atlassian.net/browse/PAY-3' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-3'],
      confidence: 1,
      detection: 'manual',
    });

    await graphIngestConsumer({ body: { decisionIds: [decision.id], operationType: 'NORMAL' } });

    deleteObjectsSpy.mockResolvedValueOnce({ success: false, error: 'Rate limited' });
    await saveConfig({ allowedProjects: [], graphIngestion: true });
    await graphIngestConsumer({ body: { decisionIds: [decision.id], operationType: 'NORMAL' } });

    expect((await getDecision(decision.id)).graph.ingested).toBe(true);
    expect((await getIngestState()).pendingIds).toContain(decision.id);
  });

  it('computeRemovalsOnConfigChange detects ingested decisions losing eligibility', async () => {
    const { computeRemovalsOnConfigChange } = await import('../../src/core/graphEligibility.js');
    const prev = { allowedProjects: ['PAY', 'CORE'], allowedSpaces: [], graphIngestion: true };
    const next = { allowedProjects: ['PAY'], allowedSpaces: [], graphIngestion: true };

    const decisions = [
      { id: 'd1', status: 'accepted', scope: { projectKey: 'PAY' }, graph: { ingested: true } },
      { id: 'd2', status: 'accepted', scope: { projectKey: 'CORE' }, graph: { ingested: true } },
      { id: 'd3', status: 'accepted', scope: { projectKey: 'CORE' }, graph: { ingested: false } },
    ];

    expect(computeRemovalsOnConfigChange(prev, next, decisions)).toEqual(['d2']);
  });

  it('resets graph.ingested=false on all decisions when connector is DELETED', async () => {
    const { createOrMergeDecision, getDecision, setGraphState } = await import(
      '../../src/store/decisions.js'
    );
    const { setConnectionId, getIngestState } = await import('../../src/store/ingestState.js');
    const { onConnectionChange } = await import('../../src/handlers/graph/onConnectionChange.js');

    await setConnectionId('conn-1');
    const { decision } = await createOrMergeDecision({
      title: 'Use Postgres',
      summary: 'Postgres',
      status: 'accepted',
      source: { type: 'manual', issueKey: 'PAY-4', url: 'https://x.atlassian.net/browse/PAY-4' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-4'],
      confidence: 1,
      detection: 'manual',
    });
    await setGraphState(decision.id, { ingested: true, lastSeq: decision.seq });

    await onConnectionChange({ body: { action: 'DELETED', connectionId: 'conn-1' } });
    expect((await getIngestState()).connectionId).toBeNull();
    expect((await getDecision(decision.id)).graph.ingested).toBe(false);
  });
});
