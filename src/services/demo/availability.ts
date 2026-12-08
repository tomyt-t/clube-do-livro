import { decodeDays, encodeDays, meetingDays } from '@/domain/availability';
import { planOf } from '@/domain/schedule';
import type { CycleId } from '@/domain/types';

import type { ClubPort } from '../backend';

import { deny, pause, requireSelf, type DemoContext } from './context';

type AvailabilityActions = Pick<ClubPort, 'watchAvailability' | 'saveAvailability'>;

/** Mirrors the rules' `isAvailability`: the days of the meeting of a book being read. */
function openDays(context: DemoContext, cycleId: CycleId): string[] {
  const cycle = context.store.current.cycles[cycleId];
  const plan = cycle?.status === 'reading' ? planOf(cycle) : null;
  return plan ? meetingDays(plan).map(String) : deny();
}

export function availabilityActions(context: DemoContext): AvailabilityActions {
  return {
    watchAvailability: (cycleId, subscriber) =>
      context.store.watch(
        (state) =>
          Object.entries(state.availability[cycleId] ?? {}).map(([uid, days]) => ({
            uid,
            slots: decodeDays(days),
          })),
        subscriber.next,
      ),

    saveAvailability: async ({ cycleId, uid, slots }) => {
      await pause(context);
      requireSelf(context, uid);
      const open = openDays(context, cycleId);
      const days = encodeDays(slots);
      if (Object.keys(days).some((day) => !open.includes(day))) deny();
      context.store.update((state) => {
        state.availability[cycleId] = { ...state.availability[cycleId], [uid]: days };
      });
    },
  };
}
