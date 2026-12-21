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

vi.mock('../../src/integrations/jira.js', () => ({
  getIssue: async () => null,
  getSiteBaseUrl: async () => 'https://example.atlassian.net',
  normalizeJiraIssue: (raw) => raw,
  listProjects: async () => [{ id: '1', key: 'PAY', name: 'Payments' }],
  searchJql: async () => [],
  getIssueComments: async () => [],
  getUserDisplayNames: async () => new Map(),
}));

vi.mock('../../src/integrations/confluence.js', () => ({
  getPage: async () => null,
  listSpaces: async () => [],
}));

describe('T0-1: sample data loader, removal, and Teamwork Graph exclusion', () => {
  beforeEach(() => {
    kvsStore.clear();
  });

  it('creates 10 idempotent sample decisions, excludes them from graph, detects conflicts, and removes only samples', async () => {
    const { saveConfig } = await import('../../src/core/config.js');
    const { isGraphEligible } = await import('../../src/core/graphEligibility.js');
    const { findConflicts } = await import('../../src/core/conflicts.js');
    const { createOrMergeDecision, listAllDecisions, listDecisionsByProject } = await import(
      '../../src/store/decisions.js'
    );
    const { adminResolver } = await import('../../src/handlers/resolvers/adminResolver.js');

    await saveConfig({ allowedProjects: ['PAY'], graphIngestion: true });

    // Rejects non-allow-listed project
    const rejected = await adminResolver({
      call: { functionKey: 'loadSampleData', payload: { projectKey: 'NOPE' } },
      context: {},
    });
    expect(rejected.error).toMatch(/allow-list/i);

    // Loading twice yields 10 (not 20)
    const first = await adminResolver({
      call: { functionKey: 'loadSampleData', payload: { projectKey: 'PAY' } },
      context: {},
    });
    expect(first.created).toBe(10);

    const second = await adminResolver({
      call: { functionKey: 'loadSampleData', payload: { projectKey: 'PAY' } },
      context: {},
    });
    expect(second.created).toBe(0);

    const all = await listAllDecisions();
    expect(all).toHaveLength(10);
    expect(all.every((d) => d.sample === true && d.title.startsWith('[Sample] '))).toBe(true);

    // Never graph-eligible even if accepted + allow-listed
    const cfg = { allowedProjects: ['PAY'], allowedSpaces: [], graphIngestion: true, autoCommentOnConflict: false, confidenceThreshold: 0.42 };
    for (const d of all) {
      expect(isGraphEligible(d, cfg)).toBe(false);
    }

    // Conflict matching finds Postgres-not-DynamoDB sample
    const conflicts = findConflicts({
      issue: {
        key: 'PAY-99',
        projectKey: 'PAY',
        summary: 'Switch ledger storage to DynamoDB',
        description: 'Replace Postgres with DynamoDB for ledger items.',
        components: [],
        labels: [],
      },
      decisions: all,
    });
    expect(conflicts.length).toBeGreaterThan(0);
    expect(conflicts[0].decisionTitle.toLowerCase()).toContain('postgres');

    // Add one real manual decision alongside samples
    const { decision: manual } = await createOrMergeDecision({
      title: 'Real team decision',
      summary: 'Keep strict audit logs',
      status: 'accepted',
      source: { type: 'manual', url: '' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: [],
      confidence: 1,
      detection: 'manual',
    });

    // removeSampleData removes ONLY sample records + cleans project index
    const removed = await adminResolver({
      call: { functionKey: 'removeSampleData', payload: {} },
      context: {},
    });
    expect(removed.removed).toBe(10);

    const remaining = await listAllDecisions();
    expect(remaining.map((d) => d.id)).toEqual([manual.id]);
    const projRemaining = await listDecisionsByProject('PAY');
    expect(projRemaining.map((d) => d.id)).toEqual([manual.id]);
  });
});
