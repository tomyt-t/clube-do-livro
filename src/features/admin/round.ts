import {
  afterReading,
  findActiveElection,
  findCurrentReading,
  findUpcoming,
  type AfterReading,
} from '@/domain/cycle';
import { splitTitle } from '@/domain/book';
import type { Cycle } from '@/domain/types';

/** The title of the reading a round chose, without its author. */
export const titleOf = (cycle: Cycle) => splitTitle(cycle.winner?.book.title ?? '').title;

/**
 * Where the choice of the next reading stands, from the organizer's point of
 * view. It may run while a book is still being read (see `readingOf`).
 */
export type Round =
  | { kind: 'idle' }
  | { kind: 'nominating'; cycle: Cycle }
  | { kind: 'voting'; cycle: Cycle }
  | { kind: 'tallying'; cycle: Cycle }
  /** Chosen, waiting for the book being read to end; with none, about to start. */
  | { kind: 'chosen'; cycle: Cycle; reading: Cycle | null }
  /** No round yet for what comes after the book being read: the organizer may open it now. */
  | { kind: 'closed'; reading: Cycle };

export function roundOf(cycles: readonly Cycle[]): Round {
  const election = findActiveElection(cycles);
  const reading = findCurrentReading(cycles);
  if (election?.status === 'nominating') return { kind: 'nominating', cycle: election };
  if (election?.status === 'voting') return { kind: 'voting', cycle: election };
  if (election?.status === 'tallying') return { kind: 'tallying', cycle: election };
  const chosen = findUpcoming(cycles);
  if (chosen) return { kind: 'chosen', cycle: chosen, reading };
  return reading ? { kind: 'closed', reading } : { kind: 'idle' };
}

/** The book being read, and what its end leads to. */
export interface Reading {
  cycle: Cycle;
  after: AfterReading;
}

export function readingOf(cycles: readonly Cycle[]): Reading | null {
  const reading = findCurrentReading(cycles);
  return reading ? { cycle: reading, after: afterReading(cycles, reading) } : null;
}
