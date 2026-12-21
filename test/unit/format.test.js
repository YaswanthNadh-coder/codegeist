import { describe, expect, it } from 'vitest';

describe('T1-4: formatRelative and displayNameOrFallback', () => {
  it('formats relative timestamps cleanly and never returns raw accountId as display name', async () => {
    const { displayNameOrFallback, formatRelative } = await import('../../src/utils/format.js');
    const now = Date.parse('2026-12-21T12:00:00.000Z');

    expect(formatRelative('2026-12-21T11:59:40.000Z', now)).toBe('just now');
    expect(formatRelative('2026-12-21T11:57:00.000Z', now)).toBe('3 min ago');
    expect(formatRelative('2026-12-21T10:00:00.000Z', now)).toBe('2h ago');
    expect(formatRelative('2026-12-16T12:00:00.000Z', now)).toBe('5d ago');
    expect(formatRelative('2026-09-01T12:00:00.000Z', now)).toBe('2026-09-01');
    expect(formatRelative('', now)).toBe('—');

    expect(displayNameOrFallback('Maya Lin', '5b10ac8d')).toBe('Maya Lin');
    expect(displayNameOrFallback('5b10ac8d', '5b10ac8d')).toBe('Unknown user');
    expect(displayNameOrFallback('', '5b10ac8d')).toBe('Unknown user');
    expect(displayNameOrFallback(null, null)).toBe('Unknown user');
  });
});
