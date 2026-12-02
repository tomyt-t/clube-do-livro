import { findActiveElection, findCurrentReading, findUpcoming, isPastDeadline } from './cycle';
import { expiredPdfs } from './pdf';
import { isReviewClear } from './review';
import { planOf } from './schedule';
import type { Cycle, CycleStatus } from './types';

/**
 * The cycle moves on by itself, on the club's calendar (`schedule.ts`): a
 * step happens once everyone has done their part, or once its time has
 * come. "Everyone" means every member on the allowlist.
 */
export type FlowStep =
  /** Everyone answered (or the deadline passed) and someone nominated: the list opens for the check. */
  | { kind: 'start-review'; cycle: Cycle }
  /** The list is open: look for readings nominated twice and record what was found. */
  | { kind: 'check'; cycle: Cycle }
  /** The check found nothing to sort out (or the organizer sorted it out): the vote opens. */
  | { kind: 'open-voting'; cycle: Cycle }
  /** Everyone voted, there was a single nomination, or the deadline passed: the vote closes. */
  | { kind: 'close-voting'; cycle: Cycle }
  /** Voting closed: count and declare the winner, which replaces the book being read. */
  | { kind: 'declare'; cycle: Cycle }
  /**
   * The next round opens while `cycle`, the book being read, goes on: once
   * everyone finished it, or at noon on the Saturday before its meeting.
   */
  | { kind: 'open-round'; cycle: Cycle }
  /** A chosen book was left waiting with nothing being read (from before the calendar): it starts. */
  | { kind: 'start-reading'; cycle: Cycle }
  /** The reading after a book is over: its PDF leaves the club's storage. */
  | { kind: 'drop-pdf'; cycle: Cycle };

export function everyone(count: number, members: number): boolean {
  return members > 0 && count >= members;
}

type StepFor = (cycle: Cycle, members: number, now: Date) => FlowStep | null;

/**
 * Nominations: once everyone answered or the deadline passed, open the list
 * and check it; if the check found nothing, open the vote. Flagged readings
 * wait for the organizer.
 */
function nominationStep(cycle: Cycle, members: number, now: Date): FlowStep | null {
  if (cycle.review === null) {
    const closed =
      everyone(cycle.responses, members) || isPastDeadline(cycle.nominationDeadline, now);
    // Nobody let go may still be choosing again (see `isLetGo`).
    const ready = closed && cycle.letGo.length === 0;
    return ready && cycle.nominationIds.length > 0 ? { kind: 'start-review', cycle } : null;
  }
  if (cycle.review.conflicts === null) return { kind: 'check', cycle };
  return isReviewClear(cycle.review) ? { kind: 'open-voting', cycle } : null;
}

function votingStep(cycle: Cycle, members: number, now: Date): FlowStep | null {
  const closed =
    everyone(cycle.ballots, members) ||
    cycle.options.length === 1 ||
    isPastDeadline(cycle.votingDeadline, now);
  return closed ? { kind: 'close-voting', cycle } : null;
}

/** For each election status, the step that becomes ready, if any. */
const ELECTION_STEPS: Partial<Record<CycleStatus, StepFor>> = {
  nominating: nominationStep,
  voting: votingStep,
  tallying: (cycle) => ({ kind: 'declare', cycle }),
};

function electionStep(election: Cycle, members: number, now: Date): FlowStep | null {
  return ELECTION_STEPS[election.status]?.(election, members, now) ?? null;
}

/** Whether the round after a book may open by itself: everyone finished it, or its Saturday came. */
export function isRoundDue(reading: Cycle, members: number, now: Date = new Date()): boolean {
  if (everyone(reading.finishedReaders, members)) return true;
  const plan = planOf(reading);
  return plan !== null && now.getTime() >= plan.nominationsOpen.getTime();
}

/**
 * The book being read opens the round after it when that round is due and
 * not open yet. With nothing being read, a book left waiting starts.
 */
function readingStep(cycles: readonly Cycle[], members: number, now: Date): FlowStep | null {
  const reading = findCurrentReading(cycles);
  if (!reading) {
    const queued = findUpcoming(cycles);
    return queued ? { kind: 'start-reading', cycle: queued } : null;
  }
  const opened = cycles.some((cycle) => cycle.number > reading.number);
  return !opened && isRoundDue(reading, members, now)
    ? { kind: 'open-round', cycle: reading }
    : null;
}

/**
 * Everything that is ready: at most one step for the round and one for the
 * book being read (the two run side by side while the next round is chosen
 * during the book), then any PDF whose time is over.
 */
export function readyFlowSteps(
  cycles: readonly Cycle[],
  members: number,
  now: Date = new Date(),
): FlowStep[] {
  const election = findActiveElection(cycles);
  const steps = [
    election ? electionStep(election, members, now) : null,
    readingStep(cycles, members, now),
  ];
  const drops = expiredPdfs(cycles).map((cycle): FlowStep => ({ kind: 'drop-pdf', cycle }));
  return [...steps.filter((step): step is FlowStep => step !== null), ...drops];
}

/** The first thing to do next, if anything is ready. */
export function nextFlowStep(
  cycles: readonly Cycle[],
  members: number,
  now: Date = new Date(),
): FlowStep | null {
  return readyFlowSteps(cycles, members, now)[0] ?? null;
}

/**
 * The next moment a step may become due by the clock alone (a round's
 * Saturday, a deadline), so a device with the site open takes it then.
 */
export function nextFlowTime(cycles: readonly Cycle[], now: Date = new Date()): Date | null {
  const reading = findCurrentReading(cycles);
  const election = findActiveElection(cycles);
  const moments = [
    reading ? planOf(reading)?.nominationsOpen : undefined,
    election?.status === 'nominating' ? election.nominationDeadline : null,
    election?.status === 'voting' ? election.votingDeadline : null,
  ];
  const ahead = moments
    .filter((moment): moment is Date => moment instanceof Date)
    .filter((moment) => moment.getTime() > now.getTime());
  return ahead.reduce<Date | null>(
    (first, moment) => (!first || moment < first ? moment : first),
    null,
  );
}

/** Cycles have predictable ids, so the next one can only ever be opened once. */
export function cycleIdFor(number: number): string {
  return `ciclo-${String(number)}`;
}
