import { describe, expect, it } from 'vitest';

import { makeBook, makeCycle } from '@/test/factories';

import {
  cycleIdFor,
  everyone,
  isRoundDue,
  nextFlowStep,
  nextFlowTime,
  readyFlowSteps,
} from './flow';
import { planReading } from './schedule';

/** A moment in Brasília time (UTC−3). */
const brt = (iso: string) => new Date(`${iso}-03:00`);

const winner = {
  nominationId: 'n1',
  book: makeBook(),
  method: 'votes' as const,
  decidedAt: new Date(),
  drawnFrom: [],
};

/** 98 pages from Monday 7 Dec: nominations open on Saturday 19, close Sunday 20, voting Monday 21. */
const startedAt = brt('2026-12-07T12:30:00');
const plan = planReading(startedAt, 98);
const planned = makeCycle({
  number: 3,
  status: 'reading',
  winner: { ...winner, book: makeBook({ pages: 98 }) },
  readingStartedAt: startedAt,
  finishedReaders: 1,
});
const before = (moment: Date) => new Date(moment.getTime() - 60_000);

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

  it('opens the list once the nomination deadline passed, even if some never answered', () => {
    const deadline = brt('2026-12-20T12:00:00');
    const late = makeCycle({
      status: 'nominating',
      responses: 2,
      nominationIds: ['a', 'b'],
      nominationDeadline: deadline,
    });
    expect(nextFlowStep([late], 6, before(deadline))).toBeNull();
    expect(nextFlowStep([late], 6, deadline)).toEqual({ kind: 'start-review', cycle: late });
    // Nobody nominated: there is nothing to check.
    expect(nextFlowStep([{ ...late, nominationIds: [] }], 6, deadline)).toBeNull();
    // Someone let go may still choose again, deadline or not.
    const letGo = { ...late, letGo: ['x'], letGoAt: deadline };
    expect(nextFlowStep([letGo], 6, deadline)).toBeNull();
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

  it('closes the vote once its deadline passed, whoever voted', () => {
    const deadline = brt('2026-12-21T12:00:00');
    const voting = makeCycle({
      status: 'voting',
      options: ['a', 'b'],
      ballots: 1,
      votingDeadline: deadline,
    });
    expect(nextFlowStep([voting], 6, before(deadline))).toBeNull();
    expect(nextFlowStep([voting], 6, deadline)).toEqual({ kind: 'close-voting', cycle: voting });
  });

  it('declares the winner once voting closed', () => {
    expect(nextFlowStep([makeCycle({ status: 'tallying' })], 6)?.kind).toBe('declare');
  });

  it('opens the next round once everyone finished the book, which goes on', () => {
    const reading = makeCycle({ number: 3, status: 'reading', winner, finishedReaders: 6 });
    expect(nextFlowStep([reading], 6)).toEqual({ kind: 'open-round', cycle: reading });
    expect(nextFlowStep([{ ...reading, finishedReaders: 4 }], 6)).toBeNull();
    // Once the round after it is open, the book waits for that round's winner.
    const nominating = makeCycle({ number: 4, status: 'nominating' });
    expect(nextFlowStep([reading, nominating], 6)).toBeNull();
  });

  it('opens the next round at noon on the Saturday before the meeting, whoever finished', () => {
    expect(nextFlowStep([planned], 6, before(plan.nominationsOpen))).toBeNull();
    expect(nextFlowStep([planned], 6, plan.nominationsOpen)).toEqual({
      kind: 'open-round',
      cycle: planned,
    });
    const nominating = makeCycle({ number: 4, status: 'nominating', responses: 1 });
    expect(nextFlowStep([planned, nominating], 6, plan.nominationsOpen)).toBeNull();
  });

  it('waits for everyone when the book has no page count to plan by', () => {
    const unplanned = { ...planned, winner };
    expect(nextFlowStep([unplanned], 6, brt('2027-06-01T12:00:00'))).toBeNull();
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

describe('isRoundDue', () => {
  it('is due once everyone finished the book, or its Saturday came', () => {
    expect(isRoundDue({ ...planned, finishedReaders: 6 }, 6, before(plan.nominationsOpen))).toBe(
      true,
    );
    expect(isRoundDue(planned, 6, before(plan.nominationsOpen))).toBe(false);
    expect(isRoundDue(planned, 6, plan.nominationsOpen)).toBe(true);
    expect(isRoundDue({ ...planned, winner }, 6, plan.nominationsOpen)).toBe(false);
  });

  it('is never due by count while the number of members is unknown', () => {
    expect(isRoundDue({ ...planned, winner, finishedReaders: 0 }, 0)).toBe(false);
  });
});

describe('readyFlowSteps', () => {
  const reading = makeCycle({ number: 3, status: 'reading', winner, finishedReaders: 6 });

  it('moves the round on and leaves the book being read to its winner', () => {
    const voting = makeCycle({ number: 4, status: 'voting', options: ['a', 'b'], ballots: 6 });
    expect(readyFlowSteps([reading, voting], 6)).toEqual([{ kind: 'close-voting', cycle: voting }]);
  });

  it('takes nothing while the round opened during the book still waits for people', () => {
    const nominating = makeCycle({ number: 4, status: 'nominating', responses: 2 });
    expect(readyFlowSteps([reading, nominating], 6)).toEqual([]);
  });

  it('starts a book left waiting while a later round moves on', () => {
    const over = makeCycle({ number: 3, status: 'finished', winner });
    const queued = makeCycle({ number: 4, status: 'upcoming', winner });
    const tallying = makeCycle({ number: 5, status: 'tallying' });
    expect(readyFlowSteps([over, queued, tallying], 6)).toEqual([
      { kind: 'declare', cycle: tallying },
      { kind: 'start-reading', cycle: queued },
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
    const oldEn = makeCycle({ number: 2, status: 'finished', winner: { ...winner, pdfEn: pdf } });
    const next = makeCycle({ number: 3, status: 'reading', winner, finishedReaders: 1 });
    expect(readyFlowSteps([old, next], 6)).toEqual([]);
    expect(readyFlowSteps([old, { ...next, status: 'finished' }], 6)).toEqual([
      { kind: 'drop-pdf', cycle: old },
    ]);
    expect(readyFlowSteps([oldEn, { ...next, status: 'finished' }], 6)).toEqual([
      { kind: 'drop-pdf', cycle: oldEn },
    ]);
  });
});

describe('nextFlowTime', () => {
  it('wakes up on the Saturday the round after the book opens', () => {
    expect(nextFlowTime([planned], brt('2026-12-10T08:00:00'))).toEqual(plan.nominationsOpen);
    expect(nextFlowTime([planned], plan.nominationsOpen)).toBeNull();
  });

  it('wakes up when the open round is due to move on, whichever comes first', () => {
    const nominating = makeCycle({
      number: 4,
      status: 'nominating',
      nominationDeadline: plan.nominationsClose,
    });
    const voting = makeCycle({ number: 4, status: 'voting', votingDeadline: plan.votingClose });
    const now = plan.nominationsOpen;
    expect(nextFlowTime([planned, nominating], now)).toEqual(plan.nominationsClose);
    expect(nextFlowTime([planned, voting], now)).toEqual(plan.votingClose);
    expect(nextFlowTime([planned, nominating], brt('2026-12-10T08:00:00'))).toEqual(
      plan.nominationsOpen,
    );
  });

  it('has nothing to wait for without dates', () => {
    const reading = makeCycle({ number: 3, status: 'reading', winner });
    const nominating = makeCycle({ number: 4, status: 'nominating' });
    expect(nextFlowTime([reading, nominating])).toBeNull();
    expect(nextFlowTime([])).toBeNull();
  });
});
