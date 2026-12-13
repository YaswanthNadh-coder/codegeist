import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { adfToText, confluenceStorageToText, extractIssueKeys, textToAdf } from '../../src/utils/adf.js';

const samples = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, '../fixtures/adf-samples.json'), 'utf8')
);

describe('utils/adf', () => {
  it('converts ADF paragraphs, inline marks, and cards to text', () => {
    const text = adfToText(samples.simpleComment);
    expect(text).toContain('We decided to use Postgres instead of DynamoDB');
    expect(text).toContain('https://example.atlassian.net/browse/PAY-12');
  });

  it('converts headings, mentions, statuses, and bullet lists', () => {
    const text = adfToText(samples.structuredPage);
    expect(text).toContain('Decision');
    expect(text).toContain('@Alex');
    expect(text).toContain('[ACCEPTED]');
    expect(text).toContain('- Use Auth0 OIDC');
    expect(extractIssueKeys(text)).toEqual(['PAY-20']);
  });

  it('extracts text and Jira macro keys from Confluence storage XHTML', () => {
    const text = confluenceStorageToText(samples.confluenceStorage);
    expect(text).toContain('Decision');
    expect(text).toContain('PAY-31 & PAY-32');
    expect(text).toContain('PAY-33');
    expect(extractIssueKeys(text)).toEqual(['PAY-31', 'PAY-32', 'PAY-33']);
  });

  it('creates valid ADF doc from plain text', () => {
    const doc = textToAdf('Line one\nLine two');
    expect(doc.type).toBe('doc');
    expect(doc.version).toBe(1);
    expect(doc.content).toHaveLength(2);
    expect(adfToText(doc)).toBe('Line one\nLine two');
  });
});
