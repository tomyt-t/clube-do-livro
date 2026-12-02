import {
  afterReading,
  bookReplacedBy,
  canOpenNominations,
  findActiveElection,
  findCurrentReading,
  nextCycleNumber,
} from '@/domain/cycle';
import type { FlowStep } from '@/domain/flow';
import {
  ballotOptions,
  openingResults,
  flagsFor,
  type ConflictGroup,
  type DuplicateFindings,
} from '@/domain/review';
import { nominationDeadlineFor, planOf, votingDeadlineFor } from '@/domain/schedule';
import { decide, type Decision } from '@/domain/tally';
import type { Cycle, CycleId, Nomination } from '@/domain/types';

import type {
  AdminPort,
  Backend,
  DuplicateChecker,
  FlowPort,
  Subscriber,
  Unsubscribe,
} from './backend';

/**
 * The cycle's steps as complete operations. Each one is safe to retry and
 * safe to race: if someone else already took the step, the server refuses
 * the repeat and nothing changes.
 */

export type ElectionErrorCode =
  | 'election-in-progress'
  /** The round after the book being read was already opened: one ahead at most. */
  | 'already-ahead'
  | 'no-nominations'
  | 'not-closed'
  | 'nomination-missing'
  | 'nothing-to-finish';

export class ElectionError extends Error {
  readonly code: ElectionErrorCode;

  constructor(code: ElectionErrorCode) {
    super(code);
    this.name = 'ElectionError';
    this.code = code;
  }
}

export interface FlowContext {
  /** Every cycle, to know whether another book is being read. */
  cycles: readonly Cycle[];
  /** The nominations of the cycle the step is about (read only for the steps that need them). */
  nominations: readonly Nomination[];
  checker: DuplicateChecker;
}

/**
 * Opens the vote with every nomination left after merges, merged ones ahead
 * by their nominators. It closes at the latest a day after nominations were
 * due to (a round from before the calendar has no deadline).
 */
export async function openVoting(flow: FlowPort, cycle: Cycle) {
  const options = ballotOptions(cycle.nominationIds, cycle.merged);
  if (options.length === 0) throw new ElectionError('no-nominations');
  const due = cycle.nominationDeadline;
  await flow.startVoting({
    cycleId: cycle.id,
    options,
    opening: openingResults(options, cycle.merged),
    votingDeadline: due ? votingDeadlineFor(due) : null,
  });
}

/** When a round opened now after the book being read (if any) closes its nominations. */
export function deadlineForNextRound(cycles: readonly Cycle[], now: Date = new Date()): Date {
  const reading = findCurrentReading(cycles);
  return nominationDeadlineFor(reading ? planOf(reading) : null, now);
}

/**
 * The organizer opens a round by hand: the first one, or the next one
 * before it opens by itself. Its nominations close on the club's calendar.
 */
export async function openNominations(
  admin: AdminPort,
  cycles: readonly Cycle[],
): Promise<CycleId> {
  if (findActiveElection(cycles)) throw new ElectionError('election-in-progress');
  if (!canOpenNominations(cycles)) throw new ElectionError('already-ahead');
  return admin.openCycle({
    number: nextCycleNumber(cycles),
    nominationDeadline: deadlineForNextRound(cycles),
  });
}

/** The round after the book being read opens by itself (see `isRoundDue`). */
export async function openRoundAfter(flow: FlowPort, reading: Cycle, cycles: readonly Cycle[]) {
  await flow.openRound({
    number: reading.number + 1,
    nominationDeadline: deadlineForNextRound(cycles),
  });
}

/**
 * Counts and declares the winner of a closed vote: most votes, then most
 * first choices, then a draw fixed by the closing time.
 */
export async function declareResult(
  flow: FlowPort,
  cycle: Cycle,
  context: FlowContext,
): Promise<Decision> {
  const closedAt = cycle.votingClosedAt?.getTime();
  if (cycle.status !== 'tallying' || closedAt === undefined) throw new ElectionError('not-closed');
  const results = await flow.readResults(cycle.id);
  const decision = decide(cycle.options, results, closedAt);
  const nomination = context.nominations.find((n) => n.id === decision.nominationId);
  if (!nomination) throw new ElectionError('nomination-missing');

  await flow.declareWinner({
    cycleId: cycle.id,
    nominationId: nomination.id,
    book: nomination.book,
    method: decision.method,
    drawnFrom: decision.drawnFrom,
    results,
    replaces: bookReplacedBy(context.cycles, cycle)?.id ?? null,
  });
  return decision;
}

/**
 * Runs the duplicate check on what would be on the ballot: the round's list,
 * minus readings merged away. A group made only of readings flagged earlier
 * this round was already sorted out by the organizer, so it is not raised
 * again.
 */
async function checkNominations(
  checker: DuplicateChecker,
  cycle: Cycle,
  nominations: readonly Nomination[],
): Promise<DuplicateFindings> {
  const listed = nominations.filter(
    ({ id }) => cycle.nominationIds.includes(id) && !(id in cycle.merged),
  );
  const found = await checker.findDuplicates(listed);
  const fresh = ({ ids }: ConflictGroup) => !ids.every((id) => cycle.flagged.includes(id));
  return { same: found.same.filter(fresh), unsure: found.unsure.filter(fresh) };
}

/**
 * Ends a book by hand. The next round opens with it, unless it is already
 * running; a book chosen before the calendar, left waiting, starts in the
 * same step.
 */
async function endReading(flow: FlowPort, reading: Cycle, cycles: readonly Cycle[]) {
  const after = afterReading(cycles, reading);
  if (after.kind === 'opens-round') {
    await flow.finishAndOpenNext({
      cycleId: reading.id,
      nextNumber: after.number,
      nominationDeadline: deadlineForNextRound(cycles),
    });
    return;
  }
  await flow.finishReading({
    cycleId: reading.id,
    startNext: after.kind === 'starts-reading' ? after.cycle.id : null,
  });
}

export async function takeFlowStep(
  flow: FlowPort,
  step: FlowStep,
  context: FlowContext,
): Promise<void> {
  const { cycle } = step;
  switch (step.kind) {
    case 'start-review':
      await flow.startReview(cycle.id);
      return;
    case 'check': {
      // The check only points; the organizer validates every group.
      const found = await checkNominations(context.checker, cycle, context.nominations);
      await flow.recordReview(cycle.id, flagsFor(found, cycle));
      return;
    }
    case 'open-voting':
      await openVoting(flow, cycle);
      return;
    case 'close-voting':
      await flow.closeVoting(cycle.id);
      return;
    case 'declare':
      await declareResult(flow, cycle, context);
      return;
    case 'open-round':
      await openRoundAfter(flow, cycle, context.cycles);
      return;
    case 'start-reading':
      await flow.startReading(cycle.id);
      return;
    case 'drop-pdf':
      await flow.dropReadingPdf(cycle.id);
  }
}

/** The first value a watch emits, then it stops listening. */
export function readOnce<T>(watch: (subscriber: Subscriber<T>) => Unsubscribe): Promise<T> {
  return new Promise((resolve, reject) => {
    const unsubscribe = watch({
      next: (value) => {
        // Watches emit asynchronously, so `unsubscribe` is assigned by now.
        queueMicrotask(() => {
          unsubscribe();
        });
        resolve(value);
      },
      error: reject,
    });
  });
}

/**
 * Takes a step with the nominations it needs, read once from the backend.
 * Only declaring the winner needs them, and only then may they be read:
 * they stay hidden until the vote opens.
 */
export async function advance(backend: Backend, step: FlowStep, cycles: readonly Cycle[]) {
  const nominations =
    step.kind === 'declare' || step.kind === 'check'
      ? await readOnce<Nomination[]>((s) => backend.club.watchNominations(step.cycle.id, s))
      : [];
  await takeFlowStep(backend.flow, step, {
    cycles,
    nominations,
    checker: backend.checker,
  });
}

/**
 * The organizer's manual way to end a book before the next one replaces it
 * (that is how a book ends by itself).
 */
export async function finishCurrentReading(flow: FlowPort, cycles: readonly Cycle[]) {
  const reading = findCurrentReading(cycles);
  if (!reading) throw new ElectionError('nothing-to-finish');
  await endReading(flow, reading, cycles);
}
