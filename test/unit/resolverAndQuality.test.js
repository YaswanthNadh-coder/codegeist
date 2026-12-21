import fs from 'node:fs';
import path from 'node:path';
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

const getIssueMock = vi.fn(async () => null);
const listSpacesMock = vi.fn(async () => {
  throw new Error('HTTP 401');
});

vi.mock('../../src/integrations/jira.js', () => ({
  getIssue: (...args) => getIssueMock(...args),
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
  listProjects: async () => [{ id: '1', key: 'PAY', name: 'Payments' }],
  searchJql: async () => [],
  getIssueComments: async () => [],
  getUserDisplayNames: async () => new Map(),
}));

vi.mock('../../src/integrations/confluence.js', () => ({
  getPage: async () => null,
  listSpaces: (...args) => listSpacesMock(...args),
}));

import { createDecisionRecord } from '../../src/core/decisionModel.js';
import { extractDecision, extractRejectedTerms } from '../../src/core/detect.js';
import { findConflicts } from '../../src/core/conflicts.js';
import { truncateWords } from '../../src/utils/text.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

describe('CJS/ESM Forge SDK import safety', () => {
  it('avoids default imports of @forge/resolver and @forge/api across src/', () => {
    const files = [
      'src/handlers/resolvers/issuePanelResolver.js',
      'src/handlers/resolvers/globalPageResolver.js',
      'src/handlers/resolvers/adminResolver.js',
      'src/integrations/jira.js',
      'src/integrations/confluence.js',
      'src/integrations/teamworkGraphQuery.js',
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(content).not.toMatch(/import\s+Resolver\s+from\s+'@forge\/resolver'/);
      expect(content).not.toMatch(/new\s+Resolver\s*\(/);
      expect(content).not.toMatch(/import\s+api\b[^'"]*from\s+'@forge\/api'/);
    }
  });

  it('imports React in every frontend .jsx file and avoids invalid space.125 tokens', () => {
    const walk = (dir) =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return walk(full);
        return entry.name.endsWith('.jsx') ? [full] : [];
      });
    const jsxFiles = walk(path.join(ROOT, 'src', 'frontend'));
    expect(jsxFiles.length).toBeGreaterThanOrEqual(10);
    for (const file of jsxFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content, `${file} must import React`).toMatch(/import\s+React\b[^'"]*from\s+'react'/);
      expect(content, `${file} contains invalid space.125 token`).not.toContain('space.125');
    }
  });
});

describe('Detection and conflict precision regressions', () => {
  it('preserves negative polarity on Rejected: leads', () => {
    const ex = extractDecision(
      'Rejected: GraphQL federation for internal microservices due to operational overhead and schema drift.'
    );
    expect(ex).not.toBeNull();
    expect(ex.title).toBe('Reject: GraphQL federation for internal microservices');
  });

  it('truncates long titles on word boundaries', () => {
    const ex = extractDecision(
      'Outcome: Use ULIDs instead of auto-increment integers for public order IDs to prevent volume enumeration while keeping B-tree index locality.'
    );
    expect(ex).not.toBeNull();
    expect(ex.title.length).toBeLessThanOrEqual(120);
    expect(ex.title).not.toMatch(/\bin…$/);
    expect(ex.title).toContain('B-tree…');
    expect(truncateWords('Alpha beta gamma delta', 15)).toBe('Alpha beta…');
  });

  it('filters generic modifiers like "custom" out of rejected terms', () => {
    const terms = extractRejectedTerms(
      "Won't build custom retry scheduler; we'll use Forge async events queue instead."
    );
    expect(terms).not.toContain('custom');
    expect(terms).not.toContain('retry');
  });

  it('ignores shared demo labels and flags only genuine contradictions', () => {
    const d1 = createDecisionRecord(
      {
        id: 'd-1',
        title: 'Use Postgres, not DynamoDB',
        summary: 'We decided to use Postgres, not DynamoDB, because we need ACID transactions.',
        status: 'accepted',
        source: { type: 'jira-comment', issueKey: 'PAY-1', url: '' },
        scope: { projectKey: 'PAY', components: [], labels: ['precedent-demo', 'architecture'], keywords: ['postgres', 'dynamodb', 'ledger'] },
        relatedIssueKeys: ['PAY-1'],
        confidence: 0.92,
        detection: 'heuristic',
      },
      1
    );
    const d2 = createDecisionRecord(
      {
        id: 'd-2',
        title: 'Use Auth0 OIDC SSO instead of building custom JWT authentication',
        summary: 'Decision: Go with Auth0 OIDC SSO instead of building custom JWT authentication.',
        status: 'accepted',
        source: { type: 'jira-comment', issueKey: 'PAY-2', url: '' },
        scope: { projectKey: 'PAY', components: [], labels: ['precedent-demo', 'security'], keywords: ['auth0', 'oidc', 'sso', 'jwt'] },
        relatedIssueKeys: ['PAY-2'],
        confidence: 0.94,
        detection: 'heuristic',
      },
      2
    );
    const d6 = createDecisionRecord(
      {
        id: 'd-6',
        title: "Won't build custom retry scheduler; we'll use Forge async events queue instead",
        summary: "Won't build custom retry scheduler; we'll use Forge async events queue instead.",
        status: 'accepted',
        source: { type: 'jira-comment', issueKey: 'PAY-6', url: '' },
        scope: { projectKey: 'PAY', components: [], labels: ['precedent-demo', 'reliability'], keywords: ['forge', 'queue'] },
        relatedIssueKeys: ['PAY-6'],
        confidence: 0.9,
        detection: 'heuristic',
      },
      6
    );
    const d9 = createDecisionRecord(
      {
        id: 'd-9',
        title: 'Use OpenTelemetry Collector sidecars for trace ingestion',
        summary: 'Final choice: Use OpenTelemetry Collector sidecars for trace ingestion across all payment workers.',
        status: 'accepted',
        source: { type: 'jira-comment', issueKey: 'PAY-9', url: '' },
        scope: { projectKey: 'PAY', components: [], labels: ['precedent-demo', 'observability'], keywords: ['opentelemetry'] },
        relatedIssueKeys: ['PAY-9'],
        confidence: 0.8,
        detection: 'heuristic',
      },
      9
    );

    const decisions = [d1, d2, d6, d9];

    const pay13 = findConflicts({
      issue: {
        key: 'PAY-13',
        projectKey: 'PAY',
        summary: 'Create DynamoDB table for ledger transaction items',
        description: 'Switch ledger storage to DynamoDB instead of Postgres.',
        labels: ['precedent-demo', 'database'],
        components: [],
      },
      decisions,
    });
    expect(pay13.map((c) => c.decisionId)).toEqual(['d-1']);

    const pay14 = findConflicts({
      issue: {
        key: 'PAY-14',
        projectKey: 'PAY',
        summary: 'Implement custom JWT authentication service',
        description: 'Build custom JWT signing endpoints instead of Auth0 OIDC SSO.',
        labels: ['precedent-demo', 'security'],
        components: [],
      },
      decisions,
    });
    expect(pay14.map((c) => c.decisionId)).toEqual(['d-2']);

    const pay23 = findConflicts({
      issue: {
        key: 'PAY-23',
        projectKey: 'PAY',
        summary: 'Add OpenTelemetry baggage propagation for tenantId',
        description: 'Propagate tenant context across async event consumers.',
        labels: ['precedent-demo', 'observability'],
        components: [],
      },
      decisions,
    });
    expect(pay23).toEqual([]);
  });
});

describe('Resolver authorization and degraded Confluence reporting', () => {
  beforeEach(() => {
    kvsStore.clear();
    getIssueMock.mockReset();
    getIssueMock.mockResolvedValue(null);
    listSpacesMock.mockReset();
    listSpacesMock.mockRejectedValue(new Error('HTTP 401'));
  });

  it('denies dismissDecision, supersedeDecision, and confirmConflict when caller cannot view source issue', async () => {
    const { createOrMergeDecision } = await import('../../src/store/decisions.js');
    const { globalPageResolver } = await import('../../src/handlers/resolvers/globalPageResolver.js');
    const { issuePanelResolver } = await import('../../src/handlers/resolvers/issuePanelResolver.js');

    const { decision } = await createOrMergeDecision({
      title: 'Use Postgres',
      summary: 'Postgres for ledger',
      status: 'accepted',
      source: { type: 'jira-comment', issueKey: 'SEC-1', url: '' },
      scope: { projectKey: 'SEC', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['SEC-1'],
      confidence: 1,
      detection: 'manual',
    });

    const dismissRes = await globalPageResolver({
      call: { functionKey: 'dismissDecision', payload: { decisionId: decision.id } },
      context: {},
    });
    expect(dismissRes.error).toMatch(/permission/i);

    const supRes = await globalPageResolver({
      call: {
        functionKey: 'supersedeDecision',
        payload: { decisionId: decision.id, newTitle: 'Use SQLite' },
      },
      context: {},
    });
    expect(supRes.error).toMatch(/permission/i);

    const confRes = await issuePanelResolver({
      call: {
        functionKey: 'confirmConflict',
        payload: { issueKey: 'SEC-2', decisionId: decision.id },
      },
      context: {},
    });
    expect(confRes.error).toMatch(/access|permission/i);
  });

  it('reports spacesStatus=unavailable when Confluence listSpaces fails', async () => {
    const { adminResolver } = await import('../../src/handlers/resolvers/adminResolver.js');
    const state = await adminResolver({
      call: { functionKey: 'getAdminState', payload: {} },
      context: {},
    });
    expect(state.spaces).toEqual([]);
    expect(state.spacesStatus).toBe('unavailable');
  });
});
