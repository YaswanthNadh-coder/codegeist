import { describe, expect, it, vi, beforeEach } from 'vitest';

const kvsStore = new Map();
const queuePushSpy = vi.fn(async () => {});

vi.mock('@forge/kvs', () => ({
  kvs: {
    get: async (k) => kvsStore.get(k),
    set: async (k, v) => {
      kvsStore.set(k, JSON.parse(JSON.stringify(v)));
    },
    delete: async (k) => {
      kvsStore.delete(k);
    },
    batchGet: async (keys) => ({
      successfulKeys: keys
        .map((item) => (typeof item === 'string' ? item : item?.key))
        .filter((k) => kvsStore.has(k))
        .map((k) => ({ key: k, value: kvsStore.get(k) })),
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
    async push(items) {
      return queuePushSpy(items);
    }
  },
  InvocationError: class {},
  InvocationErrorCode: {},
}));

let deniedIssues = new Set();
vi.mock('../../src/integrations/jira.js', () => ({
  getIssue: async (key) =>
    deniedIssues.has(key)
      ? null
      : { key, fields: { summary: 'ok', project: { key: key.split('-')[0] } } },
  getSiteBaseUrl: async () => 'https://example.atlassian.net',
  normalizeJiraIssue: (raw) => raw,
  listProjects: async () => [],
  searchJql: async () => [],
  getIssueComments: async () => [],
  getUserDisplayNames: async () => new Map(),
}));

vi.mock('../../src/integrations/confluence.js', () => ({
  getPage: async () => null,
  listSpaces: async () => [],
}));

describe('T1-2: review queue edit-before-accept, reject reason, cues/snippet, and bulk cap', () => {
  beforeEach(() => {
    kvsStore.clear();
    queuePushSpy.mockClear();
    deniedIssues = new Set();
  });

  it('persists edited title/summary on accept, stores dismissReason, preserves cues/snippet, and enforces bulk cap & permissions', async () => {
    const { saveConfig } = await import('../../src/core/config.js');
    const { setConnectionId } = await import('../../src/store/ingestState.js');
    const { createOrMergeDecision, getDecision } = await import('../../src/store/decisions.js');
    const { globalPageResolver } = await import('../../src/handlers/resolvers/globalPageResolver.js');

    await saveConfig({ allowedProjects: ['PAY'], graphIngestion: true });
    await setConnectionId('conn-1');

    const { decision: d1 } = await createOrMergeDecision({
      title: 'Original proposed title',
      summary: 'Original summary',
      status: 'proposed',
      source: { type: 'jira-comment', issueKey: 'PAY-1', url: '' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-1'],
      confidence: 0.62,
      detection: 'heuristic',
      cues: ['going_with', 'rationale'],
      snippet: 'We are going with Postgres because of ACID transactions.',
    });

    expect(d1.cues).toEqual(['going_with', 'rationale']);
    expect(d1.snippet).toContain('going with Postgres');

    // Accept with edited title & summary -> persists edits + enqueues graph
    const acc = await globalPageResolver({
      call: {
        functionKey: 'acceptDecision',
        payload: {
          decisionId: d1.id,
          title: 'Use Postgres for core ledger',
          summary: 'Refined accepted summary',
        },
      },
      context: {},
    });
    expect(acc.updated.status).toBe('accepted');
    expect(acc.updated.title).toBe('Use Postgres for core ledger');
    expect(acc.updated.summary).toBe('Refined accepted summary');
    expect(queuePushSpy).toHaveBeenCalledTimes(1);

    // Reject with reason
    const { decision: d2 } = await createOrMergeDecision({
      title: 'Maybe use SQLite',
      summary: 'Noise comment',
      status: 'proposed',
      source: { type: 'jira-comment', issueKey: 'PAY-2', url: '' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-2'],
      confidence: 0.45,
      detection: 'heuristic',
    });
    const dis = await globalPageResolver({
      call: {
        functionKey: 'dismissDecision',
        payload: { decisionId: d2.id, reason: 'Hypothetical discussion only' },
      },
      context: {},
    });
    expect(dis.updated.status).toBe('dismissed');
    expect(dis.updated.dismissReason).toBe('Hypothetical discussion only');

    // Bulk cap at 25 + per-item permission check
    const ids = [];
    for (let i = 0; i < 27; i += 1) {
      const { decision } = await createOrMergeDecision({
        title: `Bulk item ${i}`,
        summary: `Summary ${i}`,
        status: 'proposed',
        source: { type: 'jira-comment', issueKey: i === 0 ? 'PAY-DENY' : `PAY-${100 + i}`, url: '' },
        scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
        relatedIssueKeys: [],
        confidence: 0.55,
        detection: 'heuristic',
      });
      ids.push(decision.id);
    }
    deniedIssues.add('PAY-DENY');

    const bulkRes = await globalPageResolver({
      call: {
        functionKey: 'bulkReviewDecisions',
        payload: { decisionIds: ids, action: 'dismiss', reason: 'Batch cleanup' },
      },
      context: {},
    });
    expect(bulkRes.truncated).toBe(true);
    expect(bulkRes.updatedIds).toHaveLength(24);
    expect(bulkRes.deniedIds).toEqual([ids[0]]);
    const untouched = await getDecision(ids[26]);
    expect(untouched.status).toBe('proposed');
  });
});
