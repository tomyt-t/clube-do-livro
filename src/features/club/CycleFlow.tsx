import { useEffect, useRef, useState } from 'react';

import { useBackend } from '@/app/services';
import { nextFlowTime, readyFlowSteps, type FlowStep } from '@/domain/flow';
import { advance } from '@/services/election';

import { useCycles, useMemberCount } from './use-club';

const keyOf = (step: FlowStep) => `${step.kind}:${step.cycle.id}`;

/** A little past each moment, so the server's clock agrees it has come. */
const MARGIN_MS = 15_000;
/** Timers longer than this are capped (and set again when they fire). */
const LONGEST_WAIT_MS = 24 * 60 * 60 * 1000;

/**
 * Wakes the flow up when the calendar says a step is due (a round's
 * Saturday, a deadline), with a timer on this device: nothing is fetched
 * while it waits.
 */
function useClockTick(at: Date | null): number {
  const [tick, setTick] = useState(0);
  const time = at?.getTime() ?? null;
  useEffect(() => {
    if (time === null) return;
    const wait = Math.min(Math.max(time - Date.now() + MARGIN_MS, 0), LONGEST_WAIT_MS);
    const timer = window.setTimeout(() => {
      setTick((count) => count + 1);
    }, wait);
    return () => {
      window.clearTimeout(timer);
    };
    // After a capped wait, `tick` sets the timer again for what is left.
  }, [time, tick]);
  return tick;
}

/**
 * Moves the cycle along from any member's device: when everyone has done
 * their part, or a step's time has come, the next step happens here. The
 * round and the book being read each move on their own, since the next
 * round is chosen while the book is read. If two devices try at once, the
 * server accepts only the first; the other's refusal is expected and
 * ignored, and the live data shows the result.
 */
export function CycleFlow() {
  const backend = useBackend();
  const cycles = useCycles();
  const members = useMemberCount();
  const attempted = useRef(new Set<string>());
  const tick = useClockTick(cycles.status === 'ready' ? nextFlowTime(cycles.value) : null);

  useEffect(() => {
    if (cycles.status !== 'ready') return;
    const steps = readyFlowSteps(cycles.value, members, new Date(Date.now() - MARGIN_MS));
    const ready = new Set(steps.map(keyOf));
    // A step taken (or no longer due) may come up again later: forget it.
    attempted.current.forEach((key) => {
      if (!ready.has(key)) attempted.current.delete(key);
    });
    steps.forEach((step) => {
      const key = keyOf(step);
      if (attempted.current.has(key)) return;
      attempted.current.add(key);
      advance(backend, step, cycles.value).catch(() => {
        // Someone else took the step first, or it is no longer ready: let the
        // next change try again.
        attempted.current.delete(key);
      });
    });
  }, [backend, cycles, members, tick]);

  return null;
}
