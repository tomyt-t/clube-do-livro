import type { Cycle, CycleId, CycleStatus } from '@/domain/types';

import { deny } from './context';
import type { DemoState } from './state';

/** The cycle, if it is at the step the change needs; refused otherwise, like the rules do. */
export function cycleIn(state: DemoState, cycleId: CycleId, status: CycleStatus): Cycle {
  const cycle = state.cycles[cycleId];
  if (cycle?.status !== status) deny();
  return cycle;
}

/** A cycle just opened: nominations open, every counter at zero. */
export function newDemoCycle(id: CycleId, number: number, nominationDeadline: Date | null): Cycle {
  return {
    id,
    number,
    status: 'nominating',
    responses: 0,
    nominationIds: [],
    nominationDeadline,
    votingDeadline: null,
    createdAt: new Date(),
    options: [],
    ballots: 0,
    votingOpenedAt: null,
    votingClosedAt: null,
    results: null,
    winner: null,
    readingStartedAt: null,
    finishedReaders: 0,
    finishedAt: null,
    review: null,
    merged: {},
    letGo: [],
    letGoAt: null,
    flagged: [],
  };
}
