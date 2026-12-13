import { describe, it, expect } from 'vitest';
import { extractDecision } from '../../src/core/detect.js';

const POSITIVE = [
  [
    'After discussion we decided to use Postgres instead of DynamoDB because we need transactions.',
    'Use Postgres instead of DynamoDB',
  ],
  [
    'Agreed: we will go with Kafka for the event bus. Redis streams rejected due to durability.',
    'Use Kafka for the event bus',
  ],
  ['We decided to replace the outdated auth library because of CVE-2024-1234.', null],
  ['Decision: Adopt trunk-based development.', 'Adopt trunk-based development'],
  [
    '/decision Use OAuth2 PKCE for the mobile app. Rationale: no client secret on device.',
    'Use OAuth2 PKCE for the mobile app',
  ],
];

const NEGATIVE = [
  'We decided to grab lunch at 1pm, anyone coming?',
  'We decided to meet at 3pm tomorrow.',
  'We decided to order pizza for Friday.',
  'The old ADR says we decided to use MySQL but that is outdated and being reconsidered.',
  'Should we decide to use Postgres or DynamoDB? Thoughts?',
  "We haven't decided anything yet about caching.",
  'TODO: decide on the database by Friday',
];

describe('detect regression (false positives / negatives)', () => {
  it.each(POSITIVE)('detects: %s', (text, title) => {
    const r = extractDecision(text, {});
    expect(r).not.toBeNull();
    if (title) expect(r.title).toBe(title);
    expect(r.title.length).toBeLessThanOrEqual(120);
  });

  it.each(NEGATIVE)('ignores: %s', (text) => {
    expect(extractDecision(text, {})).toBeNull();
  });
});
