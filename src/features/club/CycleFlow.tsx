import { useEffect, useRef } from 'react';

import { useBackend } from '@/app/services';
import { readyFlowSteps, type FlowStep } from '@/domain/flow';
import { advance } from '@/services/election';

import { useCycles, useMemberCount } from './use-club';

const keyOf = (step: FlowStep) => `${step.kind}:${step.cycle.id}`;

/**
 * Moves the cycle along from any member's device: when everyone has
 * answered, voted or finished the book, the next step happens here. The
 * round and the book being read each move on their own, since nominations
 * may open before the book ends. If two devices try at once, the server
 * accepts only the first; the other's refusal is expected and ignored, and
 * the live data shows the result.
 */
export function CycleFlow() {
  const backend = useBackend();
  const cycles = useCycles();
  const members = useMemberCount();
  const attempted = useRef(new Set<string>());

  useEffect(() => {
    if (cycles.status !== 'ready') return;
    const steps = readyFlowSteps(cycles.value, members);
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
  }, [backend, cycles, members]);

  return null;
}
