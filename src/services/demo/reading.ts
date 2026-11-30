import { cycleIdFor, everyone } from '@/domain/flow';
import type { Cycle, CycleId } from '@/domain/types';

import type { FlowPort } from '../backend';

import { allowWhen, deny, pause, type DemoContext } from './context';
import { cycleIn, newDemoCycle } from './cycles';
import type { DemoState } from './state';

/**
 * Mirrors the rules' `startsInTurn`: a chosen reading waits while the round
 * before it is read or waits too, unless that one ends in this very step.
 */
function waitsForPrevious(state: DemoState, cycle: Cycle, ending: CycleId | null): boolean {
  const previousId = cycleIdFor(cycle.number - 1);
  const status = state.cycles[previousId]?.status;
  return previousId !== ending && (status === 'reading' || status === 'upcoming');
}

function end(state: DemoState, cycleId: CycleId) {
  Object.assign(cycleIn(state, cycleId, 'reading'), { status: 'finished', finishedAt: new Date() });
}

function start(state: DemoState, cycleId: CycleId) {
  Object.assign(cycleIn(state, cycleId, 'upcoming'), {
    status: 'reading',
    readingStartedAt: new Date(),
  });
}

type ReadingSteps = Pick<FlowPort, 'finishAndOpenNext' | 'finishReading' | 'startReading'>;

/** Ending a book and starting the next: any member once it is time, the organizer always. */
export function readingSteps(context: DemoContext, members: () => number): ReadingSteps {
  const { store } = context;
  const everyoneFinished = (cycle: Cycle) => everyone(cycle.finishedReaders, members());

  return {
    finishAndOpenNext: async ({ cycleId, nextNumber }) => {
      await pause(context);
      const cycle = cycleIn(store.current, cycleId, 'reading');
      allowWhen(context, everyoneFinished(cycle));
      const nextId = cycleIdFor(nextNumber);
      if (nextNumber !== cycle.number + 1 || nextId in store.current.cycles) deny();
      store.update((state) => {
        end(state, cycleId);
        state.cycles[nextId] = newDemoCycle(nextId, nextNumber, null);
      });
      return nextId;
    },

    finishReading: async ({ cycleId, startNext }) => {
      await pause(context);
      const cycle = cycleIn(store.current, cycleId, 'reading');
      // A member ends the book only if its next round is already open.
      const opened = cycleIdFor(cycle.number + 1) in store.current.cycles;
      allowWhen(context, everyoneFinished(cycle) && opened);
      if (startNext !== null) {
        const queued = cycleIn(store.current, startNext, 'upcoming');
        allowWhen(context, !waitsForPrevious(store.current, queued, cycleId));
      }
      store.update((state) => {
        end(state, cycleId);
        if (startNext !== null) start(state, startNext);
      });
    },

    startReading: async (cycleId) => {
      await pause(context);
      const cycle = cycleIn(store.current, cycleId, 'upcoming');
      allowWhen(context, !waitsForPrevious(store.current, cycle, null));
      store.update((state) => {
        start(state, cycleId);
      });
    },
  };
}
