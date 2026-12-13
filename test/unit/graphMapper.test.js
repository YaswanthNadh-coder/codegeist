import { describe, expect, it } from 'vitest';
import { buildGraphObjectId, toGraphObject } from '../../src/integrations/graph.js';

describe('integrations/graph', () => {
  it('maps a decision to a valid atlassian:document object without rationale or PII', () => {
    const decision = {
      id: 'dec-123',
      seq: 42,
      title: 'Use Postgres, not DynamoDB, for ledger storage',
      summary: 'Contact alice@example.com decided to use Postgres instead of DynamoDB.',
      rationale: 'Confidential internal cost breakdown',
      status: 'accepted',
      decidedAt: '2026-12-01T10:00:00.000Z',
      decidedBy: ['acc-1'],
      source: {
        type: 'jira-comment',
        issueKey: 'PAY-12',
        url: 'https://demo.atlassian.net/browse/PAY-12?focusedCommentId=1001',
      },
      scope: {
        projectKey: 'PAY',
        components: ['ledger'],
        labels: ['architecture'],
        keywords: ['postgres'],
      },
      relatedIssueKeys: ['PAY-12', 'PAY-14'],
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:05:00.000Z',
    };

    const obj = toGraphObject(decision, 'https://demo.atlassian.net');
    expect(obj).toMatchObject({
      schemaVersion: '2.0',
      id: buildGraphObjectId('dec-123'),
      updateSequenceNumber: 42,
      displayName: 'Decision: Use Postgres, not DynamoDB, for ledger storage',
      url: 'https://demo.atlassian.net/browse/PAY-12?focusedCommentId=1001',
      createdAt: '2026-12-01T10:00:00.000Z',
      lastUpdatedAt: '2026-12-01T10:05:00.000Z',
      permissions: [
        {
          accessControls: [{ principals: [{ type: 'ATLASSIAN_WORKSPACE' }] }],
        },
      ],
      'atlassian:document': {
        type: { category: 'DOCUMENT', mimeType: 'text/plain' },
        labels: ['decision', 'accepted', 'PAY'],
      },
      associations: {
        updateSequenceNumber: 42,
        lastUpdatedAt: '2026-12-01T10:05:00.000Z',
        set: [
          {
            associationType: 'issueIdOrKeys',
            values: ['PAY-12', 'PAY-14'],
          },
        ],
      },
    });

    const serialized = JSON.stringify(obj);
    expect(serialized).not.toContain('alice@example.com');
    expect(serialized).not.toContain('Confidential internal cost breakdown');
    expect(serialized).not.toContain('acc-1');
  });

  it('falls back to siteUrl + issueKey when decision.source.url is empty', () => {
    const obj = toGraphObject(
      {
        id: 'dec-456',
        seq: 2,
        title: 'Standardize on Zod',
        summary: 'Use Zod for schema validation.',
        rationale: '',
        status: 'accepted',
        decidedAt: '2026-12-02T00:00:00.000Z',
        source: { type: 'manual', issueKey: 'PAY-99', url: '' },
        scope: { projectKey: 'PAY' },
        relatedIssueKeys: ['PAY-99'],
      },
      'https://demo.atlassian.net/'
    );
    expect(obj.url).toBe('https://demo.atlassian.net/browse/PAY-99');
  });
});
