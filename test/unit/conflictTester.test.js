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

describe('T0-2: testConflicts resolver', () => {
  beforeEach(() => {
    kvsStore.clear();
    deniedIssues = new Set();
  });

  it('finds contradicting decisions, hides restricted ones, ignores unrelated text, and rejects missing project', async () => {
    const { createOrMergeDecision } = await import('../../src/store/decisions.js');
    const { globalPageResolver } = await import('../../src/handlers/resolvers/globalPageResolver.js');

    const missing = await globalPageResolver({
      call: {
        functionKey: 'testConflicts',
        payload: { projectKey: '', summary: 'Switch to DynamoDB', description: '' },
      },
      context: {},
    });
    expect(missing.error).toMatch(/project/i);

    await createOrMergeDecision({
      title: 'Use Postgres, not DynamoDB, for ledger',
      summary: 'Use Postgres instead of DynamoDB for ACID ledger transactions.',
      status: 'accepted',
      source: { type: 'jira-comment', issueKey: 'PAY-1', url: '' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: ['postgres', 'dynamodb', 'ledger'] },
      relatedIssueKeys: ['PAY-1'],
      confidence: 0.9,
      detection: 'manual',
    });
    await createOrMergeDecision({
      title: 'Secret Redis caching decision',
      summary: 'Use Redis instead of Memcached for session caching.',
      status: 'accepted',
      source: { type: 'jira-comment', issueKey: 'PAY-SECRET', url: '' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: ['redis', 'memcached'] },
      relatedIssueKeys: ['PAY-SECRET'],
      confidence: 0.9,
      detection: 'manual',
    });
    deniedIssues.add('PAY-SECRET');

    const hit = await globalPageResolver({
      call: {
        functionKey: 'testConflicts',
        payload: {
          projectKey: 'PAY',
          summary: 'Switch ledger storage to DynamoDB',
          description: 'Replace Postgres with DynamoDB for transaction items.',
        },
      },
      context: {},
    });
    expect(hit.candidates.length).toBeGreaterThanOrEqual(1);
    expect(hit.candidates[0].score).toBeGreaterThanOrEqual(0.35);
    expect(hit.candidates[0].title).toContain('Postgres');
    expect(hit.candidates[0].explanation).toMatch(/Matched/i);

    // Restricted decision is excluded even when contradicted
    const hidden = await globalPageResolver({
      call: {
        functionKey: 'testConflicts',
        payload: {
          projectKey: 'PAY',
          summary: 'Switch caching back to Memcached',
          description: 'Replace Redis with Memcached.',
        },
      },
      context: {},
    });
    expect(hidden.candidates).toEqual([]);

    // Unrelated text returns none
    const none = await globalPageResolver({
      call: {
        functionKey: 'testConflicts',
        payload: {
          projectKey: 'PAY',
          summary: 'Update footer copyright year on receipts',
          description: 'Minor text tweak on PDF export.',
        },
      },
      context: {},
    });
    expect(none.candidates).toEqual([]);
  });
});
