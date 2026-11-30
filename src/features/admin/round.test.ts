import { describe, expect, it } from 'vitest';

import { makeBook, makeCycle } from '@/test/factories';

import { readingOf, roundOf } from './round';

const winner = {
  nominationId: 'a',
  book: makeBook(),
  method: 'votes' as const,
  decidedAt: new Date(),
  drawnFrom: [],
};

describe('roundOf', () => {
  const reading = makeCycle({ number: 1, status: 'reading', winner });

  it('is idle before the first round', () => {
    expect(roundOf([])).toEqual({ kind: 'idle' });
  });

  it('follows the round, even while a book is being read', () => {
    const voting = makeCycle({ number: 2, status: 'voting' });
    expect(roundOf([reading, voting])).toEqual({ kind: 'voting', cycle: voting });
  });

  it('shows the book already chosen, waiting for the one being read', () => {
    const queued = makeCycle({ number: 2, status: 'upcoming', winner });
    expect(roundOf([reading, queued])).toEqual({ kind: 'chosen', cycle: queued, reading });
    const over = makeCycle({ number: 1, status: 'finished', winner });
    expect(roundOf([over, queued])).toEqual({ kind: 'chosen', cycle: queued, reading: null });
  });

  it('lets the next round open while the book is read', () => {
    expect(roundOf([reading])).toEqual({ kind: 'closed', reading });
  });
});

describe('readingOf', () => {
  it('is the book being read and what its end leads to', () => {
    const reading = makeCycle({ number: 1, status: 'reading', winner });
    const nominating = makeCycle({ number: 2, status: 'nominating' });
    expect(readingOf([])).toBeNull();
    expect(readingOf([nominating])).toBeNull();
    expect(readingOf([reading])).toEqual({
      cycle: reading,
      after: { kind: 'opens-round', number: 2 },
    });
    expect(readingOf([reading, nominating])).toEqual({
      cycle: reading,
      after: { kind: 'round-goes-on', cycle: nominating },
    });
  });
});
