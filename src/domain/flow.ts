import { findActiveElection, findCurrentReading, findUpcoming } from './cycle';
import { expiredPdfs } from './pdf';
import { isReviewClear } from './review';
import type { Cycle, CycleStatus } from './types';

/**
 * The cycle moves on by itself once everyone has done their part. Until the
 * club agrees on dates, "everyone" means every member on the allowlist.
 */
export type FlowStep =
  /** Everyone answered and someone nominated: the list opens for the check. */
  | { kind: 'start-review'; cycle: Cycle }
  /** The list is open: look for readings nominated twice and record what was found. */
  | { kind: 'check'; cycle: Cycle }
  /** The check found nothing to sort out (or the organizer sorted it out): the vote opens. */
  | { kind: 'open-voting'; cycle: Cycle }
  /** Everyone voted (or there was a single nomination): the vote closes. */
  | { kind: 'close-voting'; cycle: Cycle }
  /** Voting closed: count and declare the winner. */
  | { kind: 'declare'; cycle: Cycle }
  /**
   * Everyone finished the book: it ends. The next round opens with it, unless
   * the organizer opened it ahead of time; a book that round already chose
   * starts in the same step.
   */
  | { kind: 'finish-reading'; cycle: Cycle }
  /** A chosen book was left waiting with nothing being read: it starts. */
  | { kind: 'start-reading'; cycle: Cycle }
  /** The reading after a book is over: its PDF leaves the club's storage. */
  | { kind: 'drop-pdf'; cycle: Cycle };

export function everyone(count: number, members: number): boolean {
  return members > 0 && count >= members;
}

type StepFor = (cycle: Cycle, members: number) => FlowStep | null;

/**
 * Nominations: once everyone answered, open the list and check it; if the
 * check found nothing, open the vote. Flagged readings wait for the organizer.
 */
function nominationStep(cycle: Cycle, members: number): FlowStep | null {
  if (cycle.review === null) {
    // Nobody let go may still be choosing again (see `isLetGo`).
    const ready = everyone(cycle.responses, members) && cycle.letGo.length === 0;
    return ready && cycle.nominationIds.length > 0 ? { kind: 'start-review', cycle } : null;
  }
  if (cycle.review.conflicts === null) return { kind: 'check', cycle };
  return isReviewClear(cycle.review) ? { kind: 'open-voting', cycle } : null;
}

/** For each election status, the step that becomes ready, if any. */
const ELECTION_STEPS: Partial<Record<CycleStatus, StepFor>> = {
  nominating: nominationStep,
  voting: (cycle, members) =>
    everyone(cycle.ballots, members) || cycle.options.length === 1
      ? { kind: 'close-voting', cycle }
      : null,
  tallying: (cycle) => ({ kind: 'declare', cycle }),
};

function electionStep(election: Cycle, members: number): FlowStep | null {
  return ELECTION_STEPS[election.status]?.(election, members) ?? null;
}

/**
 * The book being read ends once everyone finished it, whatever the round
 * after it is doing. With nothing being read, a chosen book starts.
 */
function readingStep(cycles: readonly Cycle[], members: number): FlowStep | null {
  const reading = findCurrentReading(cycles);
  if (reading) {
    return everyone(reading.finishedReaders, members)
      ? { kind: 'finish-reading', cycle: reading }
      : null;
  }
  const queued = findUpcoming(cycles);
  return queued ? { kind: 'start-reading', cycle: queued } : null;
}

/**
 * Everything that is ready: at most one step for the round and one for the
 * book being read (the two run side by side when nominations open before
 * the book ends), then any PDF whose time is over.
 */
export function readyFlowSteps(cycles: readonly Cycle[], members: number): FlowStep[] {
  const election = findActiveElection(cycles);
  const steps = [election ? electionStep(election, members) : null, readingStep(cycles, members)];
  const drops = expiredPdfs(cycles).map((cycle): FlowStep => ({ kind: 'drop-pdf', cycle }));
  return [...steps.filter((step): step is FlowStep => step !== null), ...drops];
}

/** The first thing to do next, if anything is ready. */
export function nextFlowStep(cycles: readonly Cycle[], members: number): FlowStep | null {
  return readyFlowSteps(cycles, members)[0] ?? null;
}

/** Cycles have predictable ids, so the next one can only ever be opened once. */
export function cycleIdFor(number: number): string {
  return `ciclo-${String(number)}`;
}
