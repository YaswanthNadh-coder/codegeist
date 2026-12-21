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
        limit: (n) => {
          if (typeof n === 'number' && n > 100) {
            throw new Error(`Limit for list query should be below 100, instead received ${n}`);
          }
          return q;
        },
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
      : { key, fields: { summary: `Summary for ${key}`, project: { key: key.split('-')[0] } } },
  getSiteBaseUrl: async () => 'https://example.atlassian.net',
  normalizeJiraIssue: (raw) => ({
    key: raw.key,
    projectKey: raw.key.split('-')[0],
    summary: raw.fields?.summary || '',
    description: '',
    components: [],
    labels: [],
    url: `https://example.atlassian.net/browse/${raw.key}`,
  }),
  listProjects: async () => [],
  searchJql: async () => [],
  getIssueComments: async () => [],
  getUserDisplayNames: async () => new Map(),
}));

vi.mock('../../src/integrations/confluence.js', () => ({
  getPage: async () => null,
  listSpaces: async () => [],
}));

describe('T1-1: persisted conflicts store and permission-filtered listConflicts', () => {
  beforeEach(() => {
    kvsStore.clear();
    deniedIssues = new Set();
  });

  it('writes open conflicts idempotently, never reopens dismissed/confirmed, resolves stale opens, and filters by permissions', async () => {
    const {
      listConflictRecords,
      syncIssueConflicts,
      updateConflictStatus,
    } = await import('../../src/store/conflicts.js');
    const { createOrMergeDecision } = await import('../../src/store/decisions.js');
    const { globalPageResolver } = await import('../../src/handlers/resolvers/globalPageResolver.js');

    const { decision: d1 } = await createOrMergeDecision({
      title: 'Use Postgres, not DynamoDB',
      summary: 'Postgres for ledger',
      status: 'accepted',
      source: { type: 'jira-comment', issueKey: 'PAY-1', url: '' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-1'],
      confidence: 0.9,
      detection: 'manual',
    });
    const { decision: d2 } = await createOrMergeDecision({
      title: 'Use Auth0 OIDC',
      summary: 'No custom JWT',
      status: 'accepted',
      source: { type: 'jira-comment', issueKey: 'PAY-SEC', url: '' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-SEC'],
      confidence: 0.9,
      detection: 'manual',
    });

    await syncIssueConflicts({
      issueKey: 'PAY-13',
      projectKey: 'PAY',
      issueSummary: 'Switch ledger to DynamoDB',
      issueUrl: 'https://example.atlassian.net/browse/PAY-13',
      candidates: [
        {
          decisionId: d1.id,
          decisionTitle: d1.title,
          decisionUrl: '',
          score: 0.92,
          reason: 'Possible conflict: dynamodb',
          matchedTerms: ['dynamodb'],
        },
        {
          decisionId: d2.id,
          decisionTitle: d2.title,
          decisionUrl: '',
          score: 0.7,
          reason: 'Possible conflict: jwt',
          matchedTerms: ['jwt'],
        },
      ],
    });

    // Idempotent second sync keeps exactly 2 records
    await syncIssueConflicts({
      issueKey: 'PAY-13',
      projectKey: 'PAY',
      issueSummary: 'Switch ledger to DynamoDB',
      candidates: [
        {
          decisionId: d1.id,
          decisionTitle: d1.title,
          score: 0.95,
          reason: 'Possible conflict: dynamodb',
          matchedTerms: ['dynamodb'],
        },
      ],
    });

    let all = await listConflictRecords({ projectKey: 'PAY' });
    // d2 no longer matched so its open record was removed/resolved
    expect(all).toHaveLength(1);
    expect(all[0].decisionId).toBe(d1.id);
    expect(all[0].score).toBe(0.95);
    expect(all[0].status).toBe('open');

    // Dismissing prevents re-opening on subsequent sync
    await updateConflictStatus('PAY-13', d1.id, 'dismissed');
    await syncIssueConflicts({
      issueKey: 'PAY-13',
      projectKey: 'PAY',
      issueSummary: 'Switch ledger to DynamoDB',
      candidates: [
        {
          decisionId: d1.id,
          decisionTitle: d1.title,
          score: 0.99,
          reason: 'Possible conflict: dynamodb',
          matchedTerms: ['dynamodb'],
        },
      ],
    });
    all = await listConflictRecords({ projectKey: 'PAY' });
    expect(all[0].status).toBe('dismissed');

    // Re-add an open conflict on restricted decision d2 and verify listConflicts hides it
    await syncIssueConflicts({
      issueKey: 'PAY-14',
      projectKey: 'PAY',
      issueSummary: 'Build custom JWT',
      candidates: [
        {
          decisionId: d2.id,
          decisionTitle: d2.title,
          score: 0.88,
          reason: 'Possible conflict: jwt',
          matchedTerms: ['jwt'],
        },
      ],
    });
    deniedIssues.add('PAY-SEC');
    const visible = await globalPageResolver({
      call: { functionKey: 'listConflicts', payload: { projectKey: 'PAY', status: 'open' } },
      context: {},
    });
    expect(visible.conflicts).toEqual([]);

    // Confirming d1 makes impactMetrics.conflictsCaught === 1
    await updateConflictStatus('PAY-13', d1.id, 'confirmed');
    deniedIssues.clear();
    const listRes = await globalPageResolver({
      call: { functionKey: 'listDecisions', payload: { projectKey: 'PAY' } },
      context: {},
    });
    expect(listRes.impactMetrics.conflictsCaught).toBe(1);
  });
});
