import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findConflicts } from '../../src/core/conflicts.js';

const fixtureData = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, '../fixtures/issues.json'), 'utf8')
);

describe('core/conflicts', () => {
  it('has at least 10 conflict fixtures', () => {
    expect(fixtureData.cases.length).toBeGreaterThanOrEqual(10);
  });

  for (const testCase of fixtureData.cases) {
    it(`handles ${testCase.id}`, () => {
      const conflicts = findConflicts({
        issue: testCase.issue,
        decisions: fixtureData.decisions,
        dismissals: testCase.dismissals || [],
      });

      if (testCase.expectConflictWith) {
        expect(conflicts.length).toBeGreaterThan(0);
        expect(conflicts[0].decisionId).toBe(testCase.expectConflictWith);
        expect(conflicts[0].score).toBeGreaterThanOrEqual(0.35);
        expect(conflicts[0].reason).toMatch(/^Possible conflict:/);
      } else {
        expect(conflicts.length).toBe(0);
      }
    });
  }

  it('does not flag the decision source issue itself as a conflict', () => {
    const conflicts = findConflicts({
      issue: {
        key: 'PAY-12',
        projectKey: 'PAY',
        summary: 'Use Postgres instead of DynamoDB for ledger',
        components: ['ledger'],
      },
      decisions: fixtureData.decisions,
    });
    expect(conflicts.find((c) => c.decisionId === 'dec-postgres')).toBeUndefined();
  });
});
