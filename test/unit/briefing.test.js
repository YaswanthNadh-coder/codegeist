import { describe, expect, it } from 'vitest';
import {
  classifyPriorWork,
  extractOpenQuestions,
  rankWhoToAsk,
} from '../../src/core/briefing.js';

describe('core/briefing pure helpers', () => {
  it('classifies Won\'t Do attempts and recent High incidents', () => {
    const now = new Date().toISOString();
    const res = classifyPriorWork({
      targetIssueKey: 'PAY-50',
      siteUrl: 'https://demo.atlassian.net',
      issues: [
        {
          key: 'PAY-10',
          fields: {
            summary: 'Custom token signer prototype',
            status: { name: 'Done' },
            resolution: { name: "Won't Do" },
            issuetype: { name: 'Task' },
            priority: { name: 'Medium' },
            labels: [],
            updated: now,
          },
        },
        {
          key: 'PAY-18',
          fields: {
            summary: 'Ledger deadlock during settlement',
            status: { name: 'Done' },
            resolution: { name: 'Done' },
            issuetype: { name: 'Incident' },
            priority: { name: 'Highest' },
            labels: ['incident'],
            updated: now,
          },
        },
        {
          key: 'PAY-50',
          fields: {
            summary: 'Self issue should be excluded',
            resolution: { name: "Won't Do" },
            issuetype: { name: 'Task' },
            updated: now,
          },
        },
      ],
    });

    expect(res.priorAttempts).toHaveLength(1);
    expect(res.priorAttempts[0].key).toBe('PAY-10');
    expect(res.incidents).toHaveLength(1);
    expect(res.incidents[0].key).toBe('PAY-18');
  });

  it('extracts recent open questions containing ? from ADF comments', () => {
    const recent = new Date().toISOString();
    const old = '2024-01-01T00:00:00.000Z';
    const { openQuestions } = extractOpenQuestions([
      {
        id: '1',
        created: recent,
        author: { displayName: 'Maya' },
        body: {
          type: 'doc',
          version: 1,
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Do we need multi-region Postgres failover?' }],
            },
          ],
        },
      },
      {
        id: '2',
        created: old,
        author: { displayName: 'Old' },
        body: {
          type: 'doc',
          version: 1,
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Old question?' }] }],
        },
      },
    ]);

    expect(openQuestions).toHaveLength(1);
    expect(openQuestions[0].author).toBe('Maya');
    expect(openQuestions[0].text).toContain('multi-region Postgres');
  });

  it('ranks whoToAsk by decision authorship and issue activity', () => {
    const people = rankWhoToAsk({
      decisions: [
        {
          id: 'd1',
          title: 'Use Postgres for ledger',
          decidedAt: '2026-12-01T00:00:00.000Z',
          decidedBy: ['acc-lead'],
        },
      ],
      comments: [
        {
          author: { accountId: 'acc-lead', displayName: 'Lead Dev' },
          created: '2026-12-02T00:00:00.000Z',
        },
        {
          author: { accountId: 'acc-rev', displayName: 'Reviewer' },
          created: '2026-12-03T00:00:00.000Z',
        },
      ],
    });

    expect(people[0].accountId).toBe('acc-lead');
    expect(people[0].displayName).toBe('Lead Dev');
  });
});
