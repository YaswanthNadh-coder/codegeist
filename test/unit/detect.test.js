import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractDecision, scoreDecisionText } from '../../src/core/detect.js';

const fixtures = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, '../fixtures/decision-texts.json'), 'utf8')
);

describe('core/detect', () => {
  it('has at least 25 positive and negative fixtures', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(25);
  });

  for (const fx of fixtures) {
    it(`scores fixture ${fx.id} as expected (${fx.expected})`, () => {
      const res = scoreDecisionText(fx.text, fx.meta || {});
      expect(res.isDecision).toBe(fx.expected);
      if (fx.expected && fx.expectedStatus) {
        expect(res.status).toBe(fx.expectedStatus);
      }
    });
  }

  it('extracts title, summary, rationale, rejectedTerms, and issue keys', () => {
    const extracted = extractDecision(
      'Decision: Use Postgres instead of DynamoDB for PAY-12 because we need ACID transactions.'
    );
    expect(extracted).not.toBeNull();
    expect(extracted.title).toContain('Postgres');
    expect(extracted.title.length).toBeLessThanOrEqual(120);
    expect(extracted.rationale).toContain('ACID transactions');
    expect(extracted.rejectedTerms).toContain('dynamodb');
    expect(extracted.relatedIssueKeys).toContain('PAY-12');
    expect(extracted.status).toBe('accepted');
  });

  it('returns null when text is too short or empty', () => {
    expect(extractDecision('')).toBeNull();
    expect(extractDecision('ok')).toBeNull();
  });
});
