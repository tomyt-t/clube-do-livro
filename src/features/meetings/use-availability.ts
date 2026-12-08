import { useCallback, useEffect, useRef, useState } from 'react';

import { useBackend } from '@/app/services';
import { useWatch, type Watched } from '@/app/use-watch';
import type { AvailabilitySlot, MemberAvailability } from '@/domain/availability';
import type { CycleId, MemberId } from '@/domain/types';
import type { Subscriber } from '@/services/backend';
import { describeError } from '@/ui/describe-error';

/** Everyone's availability for the closing meeting of a reading. */
export function useAvailability(cycleId: CycleId): Watched<MemberAvailability[]> {
  const { club } = useBackend();
  const watch = useCallback(
    (s: Subscriber<MemberAvailability[]>) => club.watchAvailability(cycleId, s),
    [club, cycleId],
  );
  return useWatch(watch);
}

/** A burst of changes waits this long after the last one, then is saved as one write. */
const SAVE_DELAY_MS = 700;

export type SaveState =
  { status: 'saved' } | { status: 'saving' } | { status: 'error'; message: string };

interface Draft {
  slots: AvailabilitySlot[];
  /** The saved slots it was made over: once they change, the server has the news. */
  base: readonly AvailabilitySlot[];
}

/**
 * Saves the member's slots a moment after the last change, the latest only,
 * and says how it went. Leaving the page saves what is still waiting.
 */
function useSlotSaver(cycleId: CycleId, uid: MemberId) {
  const { club } = useBackend();
  const [state, setState] = useState<SaveState>({ status: 'saved' });
  /** The latest edit not saved yet. */
  const waiting = useRef<AvailabilitySlot[] | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const save = useCallback(
    async (slots: AvailabilitySlot[]) => {
      setState({ status: 'saving' });
      try {
        await club.saveAvailability({ cycleId, uid, slots });
        if (waiting.current !== slots) return;
        waiting.current = null;
        setState({ status: 'saved' });
      } catch (error) {
        if (waiting.current === slots) setState({ status: 'error', message: describeError(error) });
      }
    },
    [club, cycleId, uid],
  );

  const saveSoon = useCallback(
    (slots: AvailabilitySlot[]) => {
      waiting.current = slots;
      setState({ status: 'saving' });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void save(slots), SAVE_DELAY_MS);
    },
    [save],
  );

  const retry = useCallback(() => {
    if (waiting.current) void save(waiting.current);
  }, [save]);

  useEffect(() => {
    const pending = waiting;
    const delay = timer;
    return () => {
      window.clearTimeout(delay.current);
      const slots = pending.current;
      if (slots) void club.saveAvailability({ cycleId, uid, slots }).catch(() => undefined);
    };
  }, [club, cycleId, uid]);

  return { state, saveSoon, retry };
}

/**
 * The member's own slots as they edit them: each change shows at once and
 * is saved a moment later. While it waits, saves or fails, the edits show;
 * then the saved slots again, so changes from another device come in.
 * Pass `saved` stable (memoized): a new array reads as news from the server.
 */
export function useOwnSlots(cycleId: CycleId, uid: MemberId, saved: readonly AvailabilitySlot[]) {
  const { state, saveSoon, retry } = useSlotSaver(cycleId, uid);
  const [draft, setDraft] = useState<Draft | null>(null);

  const change = useCallback(
    (slots: AvailabilitySlot[]) => {
      setDraft({ slots, base: saved });
      saveSoon(slots);
    },
    [saveSoon, saved],
  );

  const editing = draft !== null && (state.status !== 'saved' || draft.base === saved);
  return { slots: editing ? draft.slots : saved, change, state, retry };
}
