import { describe, expect, it } from 'vitest';

import { makeCycle } from '@/test/factories';

import {
  afterReading,
  bookReplacedBy,
  canEndEmptyRound,
  canOpenNominations,
  electionStep,
  findActiveElection,
  findCurrentReading,
  findUpcoming,
  finishedCycles,
  isPastDeadline,
  nextCycleNumber,
} from './cycle';

const finishedOne = makeCycle({ number: 1, status: 'finished' });
const finishedTwo = makeCycle({ number: 2, status: 'finished' });
const reading = makeCycle({ number: 3, status: 'reading' });
const voting = makeCycle({ number: 4, status: 'voting' });

describe('cycle selectors', () => {
  const cycles = [finishedOne, reading, voting, finishedTwo];

  it('finds the active election', () => {
    expect(findActiveElection(cycles)).toBe(voting);
    expect(findActiveElection([finishedOne])).toBeNull();
  });

  it('treats the counting as part of the election', () => {
    const tallying = makeCycle({ number: 5, status: 'tallying' });
    expect(findActiveElection([tallying])).toBe(tallying);
  });

  it('finds the book being read and the one coming next', () => {
    const upcoming = makeCycle({ number: 5, status: 'upcoming' });
    expect(findCurrentReading(cycles)).toBe(reading);
    expect(findUpcoming([...cycles, upcoming])).toBe(upcoming);
  });

  it('lists finished cycles newest first', () => {
    expect(finishedCycles(cycles)).toEqual([finishedTwo, finishedOne]);
  });

  it('numbers the next cycle after the highest one', () => {
    expect(nextCycleNumber(cycles)).toBe(5);
    expect(nextCycleNumber([])).toBe(1);
  });
});

describe('bookReplacedBy', () => {
  it('replaces the book of the round before while it is being read', () => {
    expect(bookReplacedBy([finishedOne, reading], { number: 4 })).toBe(reading);
  });

  it('replaces nothing when the round before is over, missing, or not the one being read', () => {
    expect(bookReplacedBy([finishedOne], { number: 2 })).toBeNull();
    expect(bookReplacedBy([], { number: 1 })).toBeNull();
    expect(bookReplacedBy([reading], { number: 5 })).toBeNull();
    const waiting = makeCycle({ number: 4, status: 'upcoming' });
    expect(bookReplacedBy([reading, waiting], { number: 5 })).toBeNull();
  });
});

describe('opening nominations while a book is read', () => {
  const upcoming = makeCycle({ number: 4, status: 'upcoming' });

  it('allows one round ahead of the book being read, never two', () => {
    expect(canOpenNominations([])).toBe(true);
    expect(canOpenNominations([finishedOne, finishedTwo])).toBe(true);
    expect(canOpenNominations([finishedOne, reading])).toBe(true);
    expect(canOpenNominations([reading, voting])).toBe(false);
    expect(canOpenNominations([reading, upcoming])).toBe(false);
  });

  it('says what the end of the book leads to', () => {
    expect(afterReading([finishedOne, reading], reading)).toEqual({
      kind: 'opens-round',
      number: 4,
    });
    expect(afterReading([reading, voting], reading)).toEqual({
      kind: 'round-goes-on',
      cycle: voting,
    });
    expect(afterReading([reading, upcoming], reading)).toEqual({
      kind: 'starts-reading',
      cycle: upcoming,
    });
  });
});

describe('canEndEmptyRound', () => {
  const MEMBERS = 4;
  /** Everyone answered and nobody nominated. */
  const empty = makeCycle({ number: 4, status: 'nominating', responses: MEMBERS });

  it('ends a round nobody nominated in once no book before it is being read', () => {
    expect(canEndEmptyRound([finishedOne, empty], empty, MEMBERS)).toBe(true);
    expect(canEndEmptyRound([{ ...reading, status: 'finished' }, empty], empty, MEMBERS)).toBe(
      true,
    );
  });

  it('keeps a round opened ahead of time open while the book before it is read', () => {
    expect(canEndEmptyRound([reading, empty], empty, MEMBERS)).toBe(false);
  });

  it('never ends a round someone can still nominate in', () => {
    const open = { ...empty, responses: MEMBERS - 1 };
    expect(canEndEmptyRound([finishedOne, open], open, MEMBERS)).toBe(false);
  });
});

describe('electionStep', () => {
  it.each([
    ['nominating', 'nominations'],
    ['voting', 'voting'],
    ['tallying', 'voting'],
    ['reading', 'result'],
  ] as const)('maps %s to %s', (status, step) => {
    expect(electionStep(status)).toBe(step);
  });
});

describe('isPastDeadline', () => {
  const now = new Date('2026-03-10T12:00:00Z');

  it('is never past an absent deadline', () => {
    expect(isPastDeadline(null, now)).toBe(false);
  });

  it('compares against the given moment', () => {
    expect(isPastDeadline(new Date('2026-03-10T11:59:59Z'), now)).toBe(true);
    expect(isPastDeadline(new Date('2026-03-10T12:00:01Z'), now)).toBe(false);
  });
});
