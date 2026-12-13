import { describe, it, expect, vi, beforeEach } from 'vitest';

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
    async push() {}
  },
  InvocationError: class {},
  InvocationErrorCode: {},
}));

const getUserDisplayNamesSpy = vi.fn(async () => new Map());
vi.mock('../../src/integrations/jira.js', () => ({
  getSiteBaseUrl: async () => 'https://x.atlassian.net',
  getIssue: async () => ({
    key: 'PAY-10',
    fields: {
      summary: 'Check ledger',
      description: null,
      project: { key: 'PAY' },
      components: [],
      labels: [],
      status: { name: 'To Do' },
      issuelinks: [],
    },
    changelog: { histories: [] },
  }),
  getIssueComments: async () => [],
  normalizeJiraIssue: (raw) => ({
    key: raw.key,
    projectKey: 'PAY',
    summary: raw.fields.summary,
    description: '',
    status: 'To Do',
    components: [],
    labels: [],
    linkedIssueKeys: [],
    url: 'https://x.atlassian.net/browse/PAY-10',
  }),
  searchJql: async () => [],
  getUserDisplayNames: (...args) => getUserDisplayNamesSpy(...args),
}));

vi.mock('../../src/integrations/confluence.js', () => ({
  getPage: async () => null,
}));

describe('F8: display name resolution & supersede validation', () => {
  beforeEach(() => {
    kvsStore.clear();
    getUserDisplayNamesSpy.mockReset();
    getUserDisplayNamesSpy.mockResolvedValue(new Map());
  });

  it('rankWhoToAsk never exposes raw accountId as displayName', async () => {
    const { rankWhoToAsk } = await import('../../src/core/briefing.js');
    const ranked = rankWhoToAsk({
      decisions: [
        {
          id: 'd1',
          title: 'Use Postgres',
          decidedAt: '2026-12-01T00:00:00.000Z',
          decidedBy: ['5b10ac8d82e05b22cc7d4ef5'],
        },
      ],
    });
    expect(ranked[0].displayName).not.toBe('5b10ac8d82e05b22cc7d4ef5');
    expect(ranked[0].displayName).toBe('Unknown user');
  });

  it('whoToAsk resolves decider display names via getUserDisplayNames and falls back to Unknown user', async () => {
    const { createOrMergeDecision } = await import('../../src/store/decisions.js');
    const { whoToAsk } = await import('../../src/handlers/actions/whoToAsk.js');

    await createOrMergeDecision({
      title: 'Use Postgres',
      summary: 'Postgres for ledger',
      status: 'accepted',
      decidedBy: ['acc-known', 'acc-missing'],
      source: { type: 'manual', issueKey: 'PAY-10', url: 'https://x.atlassian.net/browse/PAY-10' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-10'],
      confidence: 1,
      detection: 'manual',
    });

    getUserDisplayNamesSpy.mockResolvedValueOnce(new Map([['acc-known', 'Maya Lin']]));

    const res = await whoToAsk({ issueKey: 'PAY-10' });
    const byId = Object.fromEntries(res.whoToAsk.map((p) => [p.accountId, p.displayName]));
    expect(byId['acc-known']).toBe('Maya Lin');
    expect(byId['acc-missing']).toBe('Unknown user');
    expect(byId['acc-missing']).not.toBe('acc-missing');
  });

  it('supersedeDecision rejects self-supersede and non-existent replacement IDs', async () => {
    const { createOrMergeDecision } = await import('../../src/store/decisions.js');
    const { supersedeDecision } = await import('../../src/handlers/actions/supersedeDecision.js');

    const { decision } = await createOrMergeDecision({
      title: 'Use Postgres',
      summary: 'Postgres for ledger',
      status: 'accepted',
      source: { type: 'manual', issueKey: 'PAY-10', url: 'https://x.atlassian.net/browse/PAY-10' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-10'],
      confidence: 1,
      detection: 'manual',
    });

    const selfRes = await supersedeDecision({
      decisionId: decision.id,
      newDecisionId: decision.id,
      reason: 'Self loop',
    });
    expect(selfRes.error).toBeTruthy();

    const missingRes = await supersedeDecision({
      decisionId: decision.id,
      newDecisionId: 'non-existent-id',
      reason: 'Missing target',
    });
    expect(missingRes.error).toBeTruthy();
  });
});
