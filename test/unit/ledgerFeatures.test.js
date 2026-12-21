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

let allowView = true;
vi.mock('../../src/integrations/jira.js', () => ({
  getIssue: async (key) =>
    allowView
      ? {
          key,
          fields: {
            summary: 'Test issue',
            project: { key: key.split('-')[0] },
            components: [],
            labels: [],
          },
        }
      : null,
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

describe('Decision Ledger review queue, activity, health, and test detection', () => {
  beforeEach(() => {
    kvsStore.clear();
    queuePushSpy.mockClear();
    allowView = true;
  });

  it('caps activity ring buffer at 25 events and redacts emails/secrets', async () => {
    const { listActivity, recordActivity } = await import('../../src/store/activity.js');

    for (let i = 0; i < 30; i += 1) {
      await recordActivity({
        type: 'jira_comment',
        outcome: 'below_threshold',
        source: `PAY-${i}`,
        projectKey: 'PAY',
        score: 0.25,
        note: `Contact alice@example.com note ${i}`,
      });
    }

    const stored = kvsStore.get('precedent:activity:v1');
    expect(stored).toHaveLength(25);
    const recent = await listActivity(20);
    expect(recent).toHaveLength(20);
    expect(recent[0].source).toBe('PAY-29');
    expect(recent[0].note).not.toContain('alice@example.com');
    expect(recent[0].note).toContain('[redacted-email]');
  });

  it('acceptDecision enforces permissions, updates status to accepted, and enqueues eligible graph sync', async () => {
    const { createOrMergeDecision } = await import('../../src/store/decisions.js');
    const { saveConfig } = await import('../../src/core/config.js');
    const { setConnectionId } = await import('../../src/store/ingestState.js');
    const { globalPageResolver } = await import('../../src/handlers/resolvers/globalPageResolver.js');

    await saveConfig({ allowedProjects: ['PAY'], graphIngestion: true });
    await setConnectionId('conn-123');

    const { decision } = await createOrMergeDecision({
      title: 'Use Postgres for ledger',
      summary: 'Proposed Postgres migration',
      rationale: 'ACID transactions',
      status: 'proposed',
      source: { type: 'jira-comment', issueKey: 'PAY-1', url: 'https://example.atlassian.net/browse/PAY-1' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-1'],
      confidence: 0.56,
      detection: 'heuristic',
    });

    allowView = false;
    const denied = await globalPageResolver({
      call: { functionKey: 'acceptDecision', payload: { decisionId: decision.id } },
      context: {},
    });
    expect(denied.error).toMatch(/permission/i);
    expect(queuePushSpy).not.toHaveBeenCalled();

    allowView = true;
    const ok = await globalPageResolver({
      call: { functionKey: 'acceptDecision', payload: { decisionId: decision.id } },
      context: {},
    });
    expect(ok.updated.status).toBe('accepted');
    expect(queuePushSpy).toHaveBeenCalledTimes(1);
  });

  it('testDetection runs cleanly against saved threshold without writing decisions to KVS', async () => {
    const { saveConfig } = await import('../../src/core/config.js');
    const { globalPageResolver } = await import('../../src/handlers/resolvers/globalPageResolver.js');

    await saveConfig({ confidenceThreshold: 0.55 });
    const sizeBefore = kvsStore.size;

    const hit = await globalPageResolver({
      call: {
        functionKey: 'testDetection',
        payload: {
          text: 'Decision: Use Postgres instead of DynamoDB because we need ACID transactions.',
          labels: '',
        },
      },
      context: {},
    });
    expect(hit.clearsThreshold).toBe(true);
    expect(hit.threshold).toBe(0.55);
    expect(hit.extracted.title).toContain('Postgres');
    expect(kvsStore.size).toBe(sizeBefore);
  });

  it('returns accurate impact metrics, allowedProjectsCount, and health snapshots', async () => {
    const { createOrMergeDecision } = await import('../../src/store/decisions.js');
    const { saveConfig } = await import('../../src/core/config.js');
    const { saveLastConflictCheck } = await import('../../src/store/dismissals.js');
    const { recordActivity } = await import('../../src/store/activity.js');
    const { globalPageResolver } = await import('../../src/handlers/resolvers/globalPageResolver.js');

    await saveConfig({ allowedProjects: ['PAY'] });
    await createOrMergeDecision({
      title: 'Use Postgres',
      summary: 'Ledger choice',
      rationale: 'Needs ACID',
      status: 'accepted',
      source: { type: 'jira-comment', issueKey: 'PAY-1', url: '' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-1'],
      confidence: 0.9,
      detection: 'heuristic',
    });
    await createOrMergeDecision({
      title: 'Use ULIDs',
      summary: 'Public IDs',
      rationale: '',
      status: 'proposed',
      source: { type: 'jira-comment', issueKey: 'PAY-3', url: '' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-3'],
      confidence: 0.55,
      detection: 'heuristic',
    });
    await saveLastConflictCheck('PAY-13', [{ decisionId: 'd-1' }]);
    const { updateConflictStatus } = await import('../../src/store/conflicts.js');
    await updateConflictStatus('PAY-13', 'd-1', 'confirmed');
    await recordActivity({ type: 'jira_issue', outcome: 'conflicts_found', source: 'PAY-13', projectKey: 'PAY' });

    const listRes = await globalPageResolver({
      call: { functionKey: 'listDecisions', payload: {} },
      context: {},
    });
    expect(listRes.allowedProjectsCount).toBe(1);
    expect(listRes.impactMetrics.total).toBe(2);
    expect(listRes.impactMetrics.accepted).toBe(1);
    expect(listRes.impactMetrics.proposed).toBe(1);
    expect(listRes.impactMetrics.withRationale).toBe(1);
    expect(listRes.impactMetrics.conflictsCaught).toBe(1);

    const healthRes = await globalPageResolver({
      call: { functionKey: 'getLedgerHealth', payload: {} },
      context: {},
    });
    expect(healthRes.totalDecisions).toBe(2);
    expect(healthRes.recentActivity).toHaveLength(1);
    expect(healthRes.recentConflictChecks).toHaveLength(1);
    expect(healthRes.recentConflictChecks[0].issueKey).toBe('PAY-13');
  });
});
