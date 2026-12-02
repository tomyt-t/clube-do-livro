import { isLetGoSettled } from './review';
import type { Cycle, CycleStatus } from './types';

const ELECTION_STATUSES: readonly CycleStatus[] = ['nominating', 'voting', 'tallying'];

function latest(cycles: readonly Cycle[], statuses: readonly CycleStatus[]): Cycle | null {
  return cycles
    .filter((cycle) => statuses.includes(cycle.status))
    .reduce<Cycle | null>(
      (best, cycle) => (!best || cycle.number > best.number ? cycle : best),
      null,
    );
}

/** The cycle currently collecting nominations or votes, if any. */
export function findActiveElection(cycles: readonly Cycle[]): Cycle | null {
  return latest(cycles, ELECTION_STATUSES);
}

export function findCurrentReading(cycles: readonly Cycle[]): Cycle | null {
  return latest(cycles, ['reading']);
}

export function findUpcoming(cycles: readonly Cycle[]): Cycle | null {
  return latest(cycles, ['upcoming']);
}

/** Books already read, newest first. */
export function finishedCycles(cycles: readonly Cycle[]): Cycle[] {
  return cycles.filter((cycle) => cycle.status === 'finished').sort((a, b) => b.number - a.number);
}

export function nextCycleNumber(cycles: readonly Cycle[]): number {
  return cycles.reduce((max, cycle) => Math.max(max, cycle.number), 0) + 1;
}

/**
 * Nominations may open while a book is still being read, so the next one is
 * chosen before it ends: one round ahead at most. Not while a round is
 * running, or a chosen book waits its turn.
 */
export function canOpenNominations(cycles: readonly Cycle[]): boolean {
  return !findActiveElection(cycles) && !findUpcoming(cycles);
}

/**
 * What comes after the book being read. The round after it opens while it
 * is still read, and its winner replaces it; a round opened during the book
 * never ends without one (see `canEndEmptyRound`).
 */
export type AfterReading =
  /** No round yet: it opens when everyone finished the book, or on the Saturday before the meeting. */
  | { kind: 'opens-round'; number: number }
  /** A book chosen before the calendar waits its turn: it starts when this one ends. */
  | { kind: 'starts-reading'; cycle: Cycle }
  /** The next round is running: its winner replaces this book. */
  | { kind: 'round-goes-on'; cycle: Cycle };

export function afterReading(
  cycles: readonly Cycle[],
  reading: Pick<Cycle, 'number'>,
): AfterReading {
  const queued = findUpcoming(cycles);
  if (queued) return { kind: 'starts-reading', cycle: queued };
  const election = findActiveElection(cycles);
  if (election) return { kind: 'round-goes-on', cycle: election };
  return { kind: 'opens-round', number: reading.number + 1 };
}

/** Whether the round before is still being read, or waiting to be. The rules check the same. */
export function waitsForPrevious(cycles: readonly Cycle[], cycle: Pick<Cycle, 'number'>): boolean {
  const previous = cycles.find((other) => other.number === cycle.number - 1);
  return previous?.status === 'reading' || previous?.status === 'upcoming';
}

/**
 * A decided book starts right away and replaces the book still being read,
 * which ends in the same step: the book of the round before, if it is read.
 * The rules check the same.
 */
export function bookReplacedBy(
  cycles: readonly Cycle[],
  decided: Pick<Cycle, 'number'>,
): Cycle | null {
  const previous = cycles.find((other) => other.number === decided.number - 1);
  return previous?.status === 'reading' ? previous : null;
}

export type ElectionStep = 'nominations' | 'voting' | 'result';

export function electionStep(status: CycleStatus): ElectionStep {
  if (status === 'nominating') return 'nominations';
  if (status === 'voting' || status === 'tallying') return 'voting';
  return 'result';
}

export function isPastDeadline(deadline: Date | null, now: Date = new Date()): boolean {
  return deadline !== null && now.getTime() >= deadline.getTime();
}

/**
 * A round nobody nominated in, once it can get no more nominations (everyone
 * answered, or the deadline is over): there is nothing to vote on, so it can
 * only end. The rules check the same.
 */
export function isEmptyRoundOver(cycle: Cycle, members: number, now = new Date()): boolean {
  return (
    cycle.status === 'nominating' &&
    cycle.nominationIds.length === 0 &&
    isLetGoSettled(cycle, now) &&
    (cycle.responses >= members ||
      (cycle.nominationDeadline !== null && now > cycle.nominationDeadline))
  );
}

/**
 * An empty round ends only by the organizer's hand, and never while the book
 * before it is being read: a round opened ahead of time stays open until that
 * book ends, so two books are never read at once. The rules check the same.
 */
export function canEndEmptyRound(
  cycles: readonly Cycle[],
  cycle: Cycle,
  members: number,
  now = new Date(),
): boolean {
  return isEmptyRoundOver(cycle, members, now) && !waitsForPrevious(cycles, cycle);
}
