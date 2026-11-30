import { describe, expect, it } from 'vitest';

import { makeBook, makeCycle } from '@/test/factories';

import { cycleIdFor, everyone, nextFlowStep, readyFlowSteps } from './flow';

const winner = {
  nominationId: 'n1',
  book: makeBook(),
  method: 'votes' as const,
  decidedAt: new Date(),
  drawnFrom: [],
};

describe('everyone', () => {
  it('needs a known number of members', () => {
    expect(everyone(6, 6)).toBe(true);
    expect(everyone(5, 6)).toBe(false);
    expect(everyone(0, 0)).toBe(false);
  });
});

describe('nextFlowStep', () => {
  it('opens the list for the check once everyone answered and someone nominated', () => {
    const waiting = makeCycle({
      status: 'nominating',
      responses: 5,
      nominationIds: ['a', 'b', 'c'],
    });
    const ready = makeCycle({ status: 'nominating', responses: 6, nominationIds: ['a', 'b', 'c'] });
    const nobody = makeCycle({ status: 'nominating', responses: 6, nominationIds: [] });
    expect(nextFlowStep([waiting], 6)).toBeNull();
    expect(nextFlowStep([ready], 6)).toEqual({ kind: 'start-review', cycle: ready });
    expect(nextFlowStep([nobody], 6)).toBeNull();
    // Someone let go is still choosing again, even if the count says everyone answered.
    const letGo = makeCycle({ ...ready, letGo: ['x'], letGoAt: new Date() });
    expect(nextFlowStep([letGo], 6)).toBeNull();
  });

  it('checks the open list, then opens the vote only if nothing was flagged', () => {
    const answered = { status: 'nominating' as const, responses: 6, nominationIds: ['a', 'b'] };
    const checking = makeCycle({ ...answered, review: { conflicts: null } });
    const clear = makeCycle({ ...answered, review: { conflicts: [] } });
    const flagged = makeCycle({
      ...answered,
      review: { conflicts: [{ ids: ['a', 'b'], reason: 'Mesmo título.' }] },
    });
    expect(nextFlowStep([checking], 6)?.kind).toBe('check');
    expect(nextFlowStep([clear], 6)?.kind).toBe('open-voting');
    expect(nextFlowStep([flagged], 6)).toBeNull();
  });

  it('closes the vote once everyone voted, or right away with a single book', () => {
    const voting = makeCycle({ status: 'voting', options: ['a', 'b'], ballots: 6 });
    const single = makeCycle({ status: 'voting', options: ['a'], ballots: 0 });
    expect(nextFlowStep([voting], 6)?.kind).toBe('close-voting');
    expect(nextFlowStep([single], 6)?.kind).toBe('close-voting');
    expect(nextFlowStep([{ ...voting, ballots: 5 }], 6)).toBeNull();
  });

  it('declares the winner once voting closed', () => {
    expect(nextFlowStep([makeCycle({ status: 'tallying' })], 6)?.kind).toBe('declare');
  });

  it('ends the book once everyone finished it, with or without another queued', () => {
    const reading = makeCycle({ number: 3, status: 'reading', winner, finishedReaders: 6 });
    const queued = makeCycle({ number: 4, status: 'upcoming', winner });
    expect(nextFlowStep([reading], 6)).toEqual({ kind: 'finish-reading', cycle: reading });
    expect(nextFlowStep([{ ...reading, finishedReaders: 4 }], 6)).toBeNull();
    expect(nextFlowStep([reading, queued], 6)).toEqual({ kind: 'finish-reading', cycle: reading });
    expect(nextFlowStep([{ ...reading, finishedReaders: 4 }, queued], 6)).toBeNull();
  });

  it('starts a chosen book left waiting with nothing being read', () => {
    const over = makeCycle({ number: 3, status: 'finished', winner });
    const queued = makeCycle({ number: 4, status: 'upcoming', winner });
    expect(nextFlowStep([over, queued], 6)).toEqual({ kind: 'start-reading', cycle: queued });
  });

  it('names cycles by number', () => {
    expect(cycleIdFor(5)).toBe('ciclo-5');
  });
});

describe('readyFlowSteps', () => {
  const reading = makeCycle({ number: 3, status: 'reading', winner, finishedReaders: 6 });

  it('moves the round and the book being read side by side', () => {
    const voting = makeCycle({ number: 4, status: 'voting', options: ['a', 'b'], ballots: 6 });
    expect(readyFlowSteps([reading, voting], 6)).toEqual([
      { kind: 'close-voting', cycle: voting },
      { kind: 'finish-reading', cycle: reading },
    ]);
  });

  it('ends the book while the round opened ahead of time still waits for people', () => {
    const nominating = makeCycle({ number: 4, status: 'nominating', responses: 2 });
    expect(readyFlowSteps([reading, nominating], 6)).toEqual([
      { kind: 'finish-reading', cycle: reading },
    ]);
  });

  it('lets the round go on while the book is still being read', () => {
    const unfinished = { ...reading, finishedReaders: 1 };
    const tallying = makeCycle({ number: 4, status: 'tallying' });
    expect(readyFlowSteps([unfinished, tallying], 6)).toEqual([
      { kind: 'declare', cycle: tallying },
    ]);
    expect(readyFlowSteps([unfinished], 6)).toEqual([]);
  });

  it('clears the PDF of a book once the reading after it is over', () => {
    const pdf = { id: 'arquivo', name: 'livro.pdf', size: 1000, chunks: 1, pages: 10 };
    const old = makeCycle({ number: 2, status: 'finished', winner: { ...winner, pdf } });
    const next = makeCycle({ number: 3, status: 'reading', winner, finishedReaders: 1 });
    expect(readyFlowSteps([old, next], 6)).toEqual([]);
    expect(readyFlowSteps([old, { ...next, status: 'finished' }], 6)).toEqual([
      { kind: 'drop-pdf', cycle: old },
    ]);
  });
});
