import { describe, expect, it } from 'vitest';
import { sanitizeDecisionForGraph, sanitizeText } from '../../src/core/sanitize.js';

describe('core/sanitize', () => {
  it('redacts emails, bearer tokens, Atlassian tokens, and long numbers', () => {
    const input =
      'Contact alice@example.com with Bearer secretToken12345 or ATATT3xFfGF0abcdef123456 or card 4111222233334444';
    const out = sanitizeText(input, 500);
    expect(out).not.toContain('alice@example.com');
    expect(out).not.toContain('secretToken12345');
    expect(out).not.toContain('ATATT3xFfGF0abcdef123456');
    expect(out).not.toContain('4111222233334444');
    expect(out).toContain('[redacted-email]');
    expect(out).toContain('[redacted-token]');
    expect(out).toContain('[redacted-secret]');
    expect(out).toContain('[redacted-number]');
  });

  it('omits rationale and decidedBy when preparing graph payload', () => {
    const safe = sanitizeDecisionForGraph({
      id: 'd1',
      seq: 7,
      title: 'Use Postgres for ledger',
      summary: 'Contact bob@company.com decided to use Postgres.',
      rationale: 'Private internal rationale with sensitive details',
      status: 'accepted',
      decidedAt: '2026-12-01T00:00:00.000Z',
      decidedBy: ['account-123'],
      source: { type: 'jira-comment', issueKey: 'PAY-12', url: 'https://site/browse/PAY-12' },
      scope: { projectKey: 'PAY', components: [], labels: [], keywords: [] },
      relatedIssueKeys: ['PAY-13'],
    });
    expect(safe).not.toHaveProperty('rationale');
    expect(safe).not.toHaveProperty('decidedBy');
    expect(safe.summary).not.toContain('bob@company.com');
    expect(safe.relatedIssueKeys).toEqual(['PAY-13', 'PAY-12']);
  });
});
