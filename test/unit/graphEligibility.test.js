import { describe, expect, it } from 'vitest';
import { GRAPH_STATUSES, isGraphEligible, partitionForGraph } from '../../src/core/graphEligibility.js';

const STATUSES = ['accepted', 'proposed', 'superseded', 'reversed', 'dismissed'];

describe('core/graphEligibility', () => {
  it('allows only accepted, superseded, and reversed decisions in GRAPH_STATUSES', () => {
    expect([...GRAPH_STATUSES].sort()).toEqual(['accepted', 'reversed', 'superseded']);
  });

  it.each(
    STATUSES.flatMap((status) => [
      { status, allowProject: true, graphIngestion: true, expected: ['accepted', 'superseded', 'reversed'].includes(status) },
      { status, allowProject: false, graphIngestion: true, expected: false },
      { status, allowProject: true, graphIngestion: false, expected: false },
    ])
  )(
    'status=$status allowProject=$allowProject graphIngestion=$graphIngestion -> $expected',
    ({ status, allowProject, graphIngestion, expected }) => {
      const decision = {
        id: 'd1',
        status,
        scope: { projectKey: 'PAY' },
        source: {},
      };
      const config = {
        allowedProjects: allowProject ? ['PAY'] : [],
        allowedSpaces: [],
        graphIngestion,
      };
      expect(isGraphEligible(decision, config)).toBe(expected);
    }
  );

  it('supports Confluence spaceKey allow-list', () => {
    const decision = {
      id: 'd-conf',
      status: 'accepted',
      scope: { projectKey: 'OTHER' },
      source: { spaceKey: 'ARCH' },
    };
    expect(
      isGraphEligible(decision, {
        allowedProjects: [],
        allowedSpaces: ['ARCH'],
        graphIngestion: true,
      })
    ).toBe(true);
  });

  it('partitions decisions into toIngest and toRemove (ingested-but-ineligible)', () => {
    const config = { allowedProjects: ['PAY'], allowedSpaces: [], graphIngestion: true };
    const accepted = { id: '1', status: 'accepted', scope: { projectKey: 'PAY' }, graph: { ingested: false } };
    const proposed = { id: '2', status: 'proposed', scope: { projectKey: 'PAY' }, graph: { ingested: false } };
    const dismissedWasIngested = { id: '3', status: 'dismissed', scope: { projectKey: 'PAY' }, graph: { ingested: true } };
    const removedProjWasIngested = { id: '4', status: 'accepted', scope: { projectKey: 'OLD' }, graph: { ingested: true } };
    const dismissedNeverIngested = { id: '5', status: 'dismissed', scope: { projectKey: 'PAY' }, graph: { ingested: false } };

    const { toIngest, toRemove } = partitionForGraph(
      [accepted, proposed, dismissedWasIngested, removedProjWasIngested, dismissedNeverIngested],
      config
    );

    expect(toIngest.map((d) => d.id)).toEqual(['1']);
    expect(toRemove.map((d) => d.id)).toEqual(['3', '4']);
  });
});
