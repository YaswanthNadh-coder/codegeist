import { describe, expect, it } from 'vitest';

describe('T0-4: computeChecklist pure logic', () => {
  it('computes real state across admin and ledger surfaces excluding samples and marking prize steps', async () => {
    const { computeChecklist } = await import('../../src/core/checklist.js');

    const emptyAdmin = computeChecklist({
      config: { allowedProjects: [] },
      totalDecisions: 10,
      sampleCount: 10,
      graphConnected: false,
      manualFlags: {},
      surface: 'admin',
    });

    expect(emptyAdmin.completedCount).toBe(0);
    expect(emptyAdmin.totalCount).toBe(5);
    expect(emptyAdmin.steps[0].done).toBe(false);
    expect(emptyAdmin.steps[0].description).toMatch(/Select a project below/i);
    // 10 sample decisions do NOT count as first real decision
    expect(emptyAdmin.steps[1].done).toBe(false);
    expect(emptyAdmin.steps[1].description).toMatch(/sample data/i);
    expect(emptyAdmin.steps[2].badge).toMatch(/Teamwork Graph prize/i);
    expect(emptyAdmin.steps[3].badge).toMatch(/MCP prize/i);
    expect(emptyAdmin.steps[3].manualKey).toBe('mcpEnabled');
    expect(emptyAdmin.steps[4].manualKey).toBe('agentTried');

    const ledgerDone = computeChecklist({
      config: { allowedProjects: ['PAY'] },
      totalDecisions: 11,
      sampleCount: 10,
      graphConnected: true,
      manualFlags: { mcpEnabled: true, agentTried: true },
      surface: 'ledger',
    });

    expect(ledgerDone.completedCount).toBe(5);
    expect(ledgerDone.requiredDone).toBe(2);
    expect(ledgerDone.requiredTotal).toBe(2);
    expect(ledgerDone.steps[0].done).toBe(true);
    expect(ledgerDone.steps[1].done).toBe(true);

    const ledgerMissingProject = computeChecklist({
      config: { allowedProjects: [] },
      totalDecisions: 0,
      sampleCount: 0,
      graphConnected: false,
      manualFlags: {},
      surface: 'ledger',
    });
    expect(ledgerMissingProject.steps[0].description).toMatch(/Precedent settings/i);
    expect(ledgerMissingProject.steps[0].description).not.toMatch(/below/i);
  });
});
