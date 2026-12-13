import { describe, expect, it } from 'vitest';
import { buildTokens, computeIdf, similarity, tokenize } from '../../src/core/similarity.js';

describe('core/similarity', () => {
  it('tokenizes text while stripping stopwords and keeping short tech terms', () => {
    const tokens = tokenize('We should use Postgres DB v2 and Go for the API');
    expect(tokens).toContain('postgres');
    expect(tokens).toContain('db');
    expect(tokens).toContain('v2');
    expect(tokens).toContain('go');
    expect(tokens).toContain('api');
    expect(tokens).not.toContain('should');
    expect(tokens).not.toContain('the');
  });

  it('buildTokens caps at maxTokens and boosts keywords', () => {
    const tokens = buildTokens('postgres ledger storage', ['acid', 'payments'], 4);
    expect(tokens.length).toBe(4);
    expect(tokens).toContain('acid');
  });

  it('computes higher similarity for overlapping topics than unrelated ones', () => {
    const a = tokenize('Use Postgres ledger transactions instead of DynamoDB');
    const b = tokenize('Migrate payments ledger away from Postgres to DynamoDB');
    const c = tokenize('Adjust CSS padding on PDF invoice footer');
    const idf = computeIdf([a, b, c]);

    const simAB = similarity(a, b, idf);
    const simAC = similarity(a, c, idf);
    expect(simAB.score).toBeGreaterThan(simAC.score);
    expect(simAB.matchedTerms).toContain('postgres');
    expect(simAC.score).toBe(0);
  });
});
