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
  getIssue: async (key) => ({
    key,
    fields: { summary: 'Test', project: { key: key.split('-')[0] }, components: [], labels: [] },
  }),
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
  getSpace: async () => null,
  listSpaces: async () => [],
}));

describe('T1-3: agent/MCP safety and output hygiene', () => {
  beforeEach(() => {
    kvsStore.clear();
  });

  it('defaults recordDecision to proposed, keeps MCP always proposed, and only accepts when confirmed in-product', async () => {
    const { recordDecision } = await import('../../src/handlers/actions/recordDecision.js');

    const defaultRes = await recordDecision(
      { title: 'Default agent choice', summary: 'No confirmed flag', issueKey: 'PAY-1', status: 'accepted' },
      { moduleKey: 'decision-historian' }
    );
    expect(defaultRes.status).toBe('proposed');

    const mcpRes = await recordDecision(
      {
        title: 'MCP forced choice',
        summary: 'Tried confirmed over MCP',
        issueKey: 'PAY-2',
        confirmed: true,
        context: { moduleType: 'rovo:mcp' },
      },
      { moduleType: 'rovo:mcp' }
    );
    expect(mcpRes.status).toBe('proposed');

    const confirmedAgent = await recordDecision(
      {
        title: 'Confirmed in-product choice',
        summary: 'User explicitly confirmed in Rovo',
        issueKey: 'PAY-3',
        confirmed: true,
      },
      { moduleType: 'rovo:agent' }
    );
    expect(confirmedAgent.status).toBe('accepted');
  });

  it('caps oversized action results under 50 KB with truncated=true and formats { error, hint } safely', async () => {
    const { actionError, capActionResult } = await import('../../src/utils/actionResult.js');

    const big = {
      decisions: Array.from({ length: 120 }, (_, i) => ({
        id: `d-${i}`,
        title: `Decision ${i}`,
        summary: 'X'.repeat(800),
      })),
    };
    const capped = capActionResult(big, 50000);
    expect(capped.truncated).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(capped), 'utf8')).toBeLessThanOrEqual(50000);

    const err = actionError(new Error('Boom\n    at secret.js:12:4'), 'Provide issueKey.');
    expect(err.error).not.toContain('secret.js');
    expect(err.hint).toBe('Provide issueKey.');
  });
});
