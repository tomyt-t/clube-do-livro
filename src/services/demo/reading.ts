import { cycleIdFor, isRoundDue } from '@/domain/flow';
import { planOf } from '@/domain/schedule';
import type { Cycle, CycleId } from '@/domain/types';

import type { FlowPort } from '../backend';

import { allowWhen, deny, isAdmin, pause, type DemoContext } from './context';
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

type ReadingSteps = Pick<
  FlowPort,
  'openRound' | 'finishAndOpenNext' | 'finishReading' | 'startReading'
>;

const DAY_MS = 24 * 60 * 60 * 1000;
/** Mirrors the rules' `isAboutADayAway`: a device's clock may be a little off. */
const isAboutADayAway = (deadline: Date, now: Date) =>
  Math.abs(deadline.getTime() - (now.getTime() + DAY_MS)) < DAY_MS / 24;

/** Mirrors the rules' `closesNominationsInTime`. */
function closesInTime(reading: Cycle, deadline: Date, now: Date): boolean {
  const close = planOf(reading)?.nominationsClose;
  return close && close.getTime() > now.getTime()
    ? deadline.getTime() === close.getTime()
    : isAboutADayAway(deadline, now);
}

/**
 * Opening the next round while a book is read: any member once it is due,
 * the organizer always. Only the organizer ends a book by hand; otherwise
 * it ends when the next one is chosen (see `declareWinner`).
 */
export function readingSteps(context: DemoContext, members: () => number): ReadingSteps {
  const { store } = context;

  return {
    openRound: async ({ number, nominationDeadline }) => {
      await pause(context);
      const reading = cycleIn(store.current, cycleIdFor(number - 1), 'reading');
      const now = new Date();
      const id = cycleIdFor(number);
      if (id in store.current.cycles) deny();
      allowWhen(context, isRoundDue(reading, members(), now));
      if (!isAdmin(context) && !closesInTime(reading, nominationDeadline, now)) deny();
      store.update((state) => {
        state.cycles[id] = newDemoCycle(id, number, nominationDeadline);
      });
      return id;
    },

    finishAndOpenNext: async ({ cycleId, nextNumber, nominationDeadline }) => {
      await pause(context);
      const cycle = cycleIn(store.current, cycleId, 'reading');
      allowWhen(context, false);
      const nextId = cycleIdFor(nextNumber);
      if (nextNumber !== cycle.number + 1 || nextId in store.current.cycles) deny();
      store.update((state) => {
        end(state, cycleId);
        state.cycles[nextId] = newDemoCycle(nextId, nextNumber, nominationDeadline);
      });
      return nextId;
    },

    finishReading: async ({ cycleId, startNext }) => {
      await pause(context);
      cycleIn(store.current, cycleId, 'reading');
      allowWhen(context, false);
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
