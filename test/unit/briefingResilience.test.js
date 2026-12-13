import { describe, it, expect, vi } from 'vitest';

const searchJql = vi.fn();
vi.mock('../../src/integrations/jira.js', () => ({
  getSiteBaseUrl: async () => 'https://x.atlassian.net',
  getIssue: async () => ({
    key: 'PAY-9',
    fields: {
      summary: 'Add retries',
      description: null,
      project: { key: 'PAY' },
      components: [{ name: 'ledger' }],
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
    components: ['ledger'],
    labels: [],
    linkedIssueKeys: [],
    url: 'https://x.atlassian.net/browse/PAY-9',
  }),
  searchJql: (...a) => searchJql(...a),
}));
vi.mock('../../src/store/decisions.js', () => ({
  listDecisionsByIssue: async () => [],
  listDecisionsByProject: async () => [],
}));
vi.mock('../../src/store/dismissals.js', () => ({
  listDismissalsForIssue: async () => [],
}));
vi.mock('../../src/core/permissions.js', () => ({
  filterViewableDecisions: async (d) => d,
}));

describe('briefing JQL resilience', () => {
  it('never names issue types or priorities in JQL', async () => {
    const { buildRelatedIssuesJqls } = await import('../../src/core/briefing.js');
    const all = buildRelatedIssuesJqls({ projectKey: 'PAY', components: ['ledger', 'a"b'] }).join(' ');
    expect(all).not.toMatch(/issuetype|priority/i);
    expect(all).toContain('project = PAY');
    expect(all).toContain('a\\"b');
  });

  it('still returns a briefing when a Jira search fails with HTTP 400', async () => {
    searchJql.mockRejectedValue(
      Object.assign(new Error('searchJql returned 400: value Incident does not exist'), { status: 400 })
    );
    const { buildWorkBriefing } = await import('../../src/core/briefing.js');
    const b = await buildWorkBriefing('PAY-9');
    expect(b).toBeTruthy();
    expect(b.issue.key).toBe('PAY-9');
    expect(b.priorAttempts).toEqual([]);
  });

  it('merges and de-duplicates results from both queries', async () => {
    const row = (key, resolution) => ({
      key,
      fields: {
        summary: key,
        status: { name: 'Done' },
        resolution: resolution ? { name: resolution } : null,
        issuetype: { name: 'Task' },
        labels: [],
        updated: new Date().toISOString(),
      },
    });
    searchJql.mockReset();
    searchJql
      .mockResolvedValueOnce([row('PAY-1', "Won't Do")])
      .mockResolvedValueOnce([row('PAY-1', "Won't Do"), row('PAY-2', null)]);
    const { buildWorkBriefing } = await import('../../src/core/briefing.js');
    const b = await buildWorkBriefing('PAY-9');
    expect(b.priorAttempts.map((p) => p.key)).toEqual(['PAY-1']);
  });
});
