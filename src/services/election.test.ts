import { afterEach, describe, expect, it, vi } from 'vitest';

import type { FlowStep } from '@/domain/flow';
import { openingResults, type ConflictGroup } from '@/domain/review';
import { planOf, STEP_MS } from '@/domain/schedule';
import type { Cycle } from '@/domain/types';
import { drawNumber } from '@/domain/draw';
import { createDemoBackend, createEmptyDemoState } from '@/services/demo';
import { makeBook, makeCycle } from '@/test/factories';
import {
  MEMBERS,
  answerAs,
  cycleOf,
  cyclesOf,
  emptyClub,
  finishAs,
  settle,
  soloRound,
  voteAs,
} from '@/test/backend';

import type { FlowPort } from './backend';
import type { DemoBackend } from './demo';
import { ElectionError, finishCurrentReading, openNominations, takeFlowStep } from './election';

const denied = { code: 'permission-denied' };
const MINUTE_MS = 60_000;

afterEach(() => {
  vi.useRealTimers();
});

/** Moves the club's clock (and only the clock) to `moment`. */
function clockAt(moment: Date) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(moment);
}

/** Round 1 where rafa, julia and teo nominate and everyone else passes. */
async function nominatedRound(backend: DemoBackend) {
  const cycleId = await openNominations(backend.admin, []);
  const rafa = `${await answerAs(backend, cycleId, 'rafa')}`;
  const julia = `${await answerAs(backend, cycleId, 'julia')}`;
  const teo = `${await answerAs(backend, cycleId, 'teo')}`;
  for (const uid of ['bruno', 'lia', 'marina']) await answerAs(backend, cycleId, uid, null);
  return { cycleId, rafa, julia, teo };
}

/** Everyone not listed in `ballots` votes for the first two books they may. */
async function everyoneVotes(
  backend: DemoBackend,
  cycleId: string,
  ballots: Record<string, string[]>,
) {
  for (const [uid, choices] of Object.entries(ballots))
    await voteAs(backend, { cycleId, uid, choices });
}

/** Júlia nominates in the round, everyone else passes: her book is chosen. */
async function choose(backend: DemoBackend, cycleId: string) {
  await answerAs(backend, cycleId, 'julia', makeBook({ title: 'Livro de julia' }));
  for (const uid of MEMBERS.filter((member) => member !== 'julia')) {
    await answerAs(backend, cycleId, uid, null);
  }
  await settle(backend);
}

describe('openNominations', () => {
  it('names cycles by number and refuses a second open election', async () => {
    const backend = emptyClub();
    const cycleId = await openNominations(backend.admin, []);
    expect(cycleId).toBe('ciclo-1');
    expect((await cycleOf(backend, cycleId)).number).toBe(1);

    await expect(openNominations(backend.admin, await cyclesOf(backend))).rejects.toThrow(
      ElectionError,
    );
  });

  it('closes nominations a day later when nothing is being read', async () => {
    const backend = emptyClub();
    const opened = Date.now();
    const cycleId = await openNominations(backend.admin, []);
    const deadline = (await cycleOf(backend, cycleId)).nominationDeadline?.getTime() ?? 0;
    expect(deadline - opened).toBeGreaterThanOrEqual(STEP_MS);
    expect(deadline - opened).toBeLessThan(STEP_MS + MINUTE_MS);
  });
});

describe('the automatic flow', () => {
  it('waits for everyone before opening the vote', async () => {
    const backend = emptyClub();
    const cycleId = await openNominations(backend.admin, []);
    await answerAs(backend, cycleId, 'rafa');
    await settle(backend);
    expect((await cycleOf(backend, cycleId)).status).toBe('nominating');
  });

  it('opens the vote with every nomination once everyone answered', async () => {
    const backend = emptyClub();
    const { cycleId, rafa, julia, teo } = await nominatedRound(backend);
    await settle(backend);

    const cycle = await cycleOf(backend, cycleId);
    expect(cycle.status).toBe('voting');
    expect([...cycle.options].sort()).toEqual([rafa, julia, teo].sort());
    // The vote closes at the latest a day after nominations were due to.
    const due = cycle.nominationDeadline?.getTime() ?? 0;
    expect(cycle.votingDeadline?.getTime()).toBe(due + STEP_MS);
  });

  it('does not let a member open the vote early', async () => {
    const backend = emptyClub();
    const cycleId = await openNominations(backend.admin, []);
    const rafa = `${await answerAs(backend, cycleId, 'rafa')}`;
    backend.auth.signInAs('julia');
    await expect(
      backend.flow.startVoting({
        cycleId,
        options: [rafa],
        opening: openingResults([rafa], {}),
        votingDeadline: null,
      }),
    ).rejects.toMatchObject(denied);
  });

  it('opens the vote once the nomination deadline passed, without waiting for everyone', async () => {
    const backend = emptyClub();
    const cycleId = await openNominations(backend.admin, []);
    const rafa = `${await answerAs(backend, cycleId, 'rafa')}`;
    const julia = `${await answerAs(backend, cycleId, 'julia')}`;
    await settle(backend);
    const { nominationDeadline } = await cycleOf(backend, cycleId);
    if (!nominationDeadline) throw new Error('Sem prazo de indicações');

    clockAt(nominationDeadline);
    await settle(backend);
    const cycle = await cycleOf(backend, cycleId);
    expect(cycle.status).toBe('voting');
    expect([...cycle.options].sort()).toEqual([rafa, julia].sort());
  });

  it('closes the vote once its deadline passed, and counts who voted', async () => {
    const backend = emptyClub();
    const { cycleId, rafa, julia } = await nominatedRound(backend);
    await settle(backend);
    await voteAs(backend, { cycleId, uid: 'bruno', choices: [julia, rafa] });
    await settle(backend);
    const { votingDeadline } = await cycleOf(backend, cycleId);
    expect(votingDeadline).not.toBeNull();

    clockAt(new Date((votingDeadline?.getTime() ?? 0) - MINUTE_MS));
    await settle(backend);
    expect((await cycleOf(backend, cycleId)).status).toBe('voting');

    clockAt(votingDeadline ?? new Date());
    await settle(backend);
    const cycle = await cycleOf(backend, cycleId);
    expect(cycle.status).toBe('reading');
    expect(cycle.winner?.nominationId).toBe(julia);
  });

  it('declares the winner once everyone voted', async () => {
    const backend = emptyClub();
    const { cycleId, rafa, julia, teo } = await nominatedRound(backend);
    await settle(backend);
    await everyoneVotes(backend, cycleId, {
      marina: [rafa, julia],
      rafa: [julia, teo],
      julia: [rafa, teo],
      teo: [rafa, julia],
      bruno: [teo, rafa],
    });
    await settle(backend);
    expect((await cycleOf(backend, cycleId)).status).toBe('voting');

    await voteAs(backend, { cycleId, uid: 'lia', choices: [julia, rafa] });
    await settle(backend);
    const cycle = await cycleOf(backend, cycleId);
    expect(cycle.status).toBe('reading');
    expect(cycle.winner).toMatchObject({ nominationId: rafa, method: 'votes', drawnFrom: [] });
    expect(cycle.results?.votes[rafa]).toBe(5);
  });

  it('settles a tie that first choices cannot break with a draw anyone can check', async () => {
    const backend = emptyClub();
    const { cycleId, rafa, julia, teo } = await nominatedRound(backend);
    await settle(backend);
    await everyoneVotes(backend, cycleId, {
      marina: [rafa, julia],
      rafa: [julia, teo],
      julia: [rafa, teo],
      teo: [julia, rafa],
      bruno: [teo, rafa],
      lia: [teo, julia],
    });
    await settle(backend);

    const cycle = await cycleOf(backend, cycleId);
    const drawnFrom = cycle.options.filter((id) => [rafa, julia, teo].includes(id));
    expect(cycle.winner?.method).toBe('draw');
    expect(cycle.winner?.drawnFrom).toEqual(drawnFrom);
    const seed = cycle.votingClosedAt?.getTime() ?? 0;
    expect(cycle.winner?.nominationId).toBe(drawnFrom[drawNumber(seed) % 3]);
  });

  it('skips the vote when there is a single nomination', async () => {
    const backend = emptyClub();
    const cycleId = await openNominations(backend.admin, []);
    const only = await answerAs(backend, cycleId, 'rafa');
    for (const uid of MEMBERS.filter((member) => member !== 'rafa')) {
      await answerAs(backend, cycleId, uid, null);
    }
    await settle(backend);

    expect((await cycleOf(backend, cycleId)).winner).toMatchObject({
      nominationId: only,
      method: 'unopposed',
    });
  });

  it('opens the next round once everyone finished the book, which goes on', async () => {
    const backend = emptyClub();
    const cycleId = await soloRound(backend);

    for (const uid of MEMBERS.slice(0, 5)) await finishAs(backend, cycleId, uid);
    await settle(backend);
    expect((await cycleOf(backend, cycleId)).status).toBe('reading');
    expect(await cyclesOf(backend)).toHaveLength(1);

    await finishAs(backend, cycleId, 'lia');
    await settle(backend);
    expect((await cycleOf(backend, cycleId)).status).toBe('reading');
    const next = await cycleOf(backend, 'ciclo-2');
    expect(next.status).toBe('nominating');
    // Without a page count there is no calendar: nominations get a day.
    const left = (next.nominationDeadline?.getTime() ?? 0) - Date.now();
    expect(left).toBeGreaterThan(STEP_MS - MINUTE_MS);
    expect(left).toBeLessThanOrEqual(STEP_MS);
  });

  it('counts each reader once', async () => {
    const backend = emptyClub();
    const cycleId = await soloRound(backend);
    await finishAs(backend, cycleId, 'teo');
    await expect(finishAs(backend, cycleId, 'teo')).rejects.toMatchObject(denied);
  });
});

describe('the club calendar', () => {
  const brt = (iso: string) => new Date(`${iso}-03:00`);

  it('opens the next round on the Saturday before the meeting, and moves it on by the clock', async () => {
    // Chosen on a Monday afternoon: 24 pages, two days, so the club meets on Sunday 13 Dec.
    clockAt(brt('2026-12-07T15:00:00'));
    const backend = emptyClub();
    const reading = await soloRound(backend, makeBook({ title: 'Livro de rafa', pages: 24 }));
    const plan = planOf(await cycleOf(backend, reading));
    expect(plan?.meeting).toEqual(brt('2026-12-13T12:00:00'));
    if (!plan) throw new Error('Sem calendário');

    clockAt(new Date(plan.nominationsOpen.getTime() - MINUTE_MS));
    await settle(backend);
    expect(await cyclesOf(backend)).toHaveLength(1);

    clockAt(plan.nominationsOpen);
    await settle(backend);
    const round = await cycleOf(backend, 'ciclo-2');
    expect(round.status).toBe('nominating');
    expect(round.nominationDeadline).toEqual(plan.nominationsClose);
    expect((await cycleOf(backend, reading)).status).toBe('reading');

    const julia = `${await answerAs(backend, round.id, 'julia')}`;
    const teo = `${await answerAs(backend, round.id, 'teo')}`;
    clockAt(plan.nominationsClose);
    await settle(backend);
    const voting = await cycleOf(backend, round.id);
    expect(voting.status).toBe('voting');
    expect(voting.votingDeadline).toEqual(plan.votingClose);

    await voteAs(backend, { cycleId: round.id, uid: 'bruno', choices: [teo, julia] });
    clockAt(plan.votingClose);
    await settle(backend);
    // The winner starts on the Monday and replaces the book being read.
    const chosen = await cycleOf(backend, round.id);
    expect(chosen.status).toBe('reading');
    expect(chosen.winner?.nominationId).toBe(teo);
    expect(chosen.readingStartedAt).toEqual(plan.votingClose);
    expect(await cycleOf(backend, reading)).toMatchObject({
      status: 'finished',
      finishedAt: plan.votingClose,
    });
  });

  it('lets a member open the round only once it is due, with the calendar deadline', async () => {
    const backend = emptyClub();
    const reading = await soloRound(backend);
    const inADay = () => new Date(Date.now() + STEP_MS);
    const openAs = (uid: string, nominationDeadline: Date) => {
      backend.auth.signInAs(uid);
      return backend.flow.openRound({ number: 2, nominationDeadline }).finally(() => {
        backend.auth.signInAs('marina');
      });
    };
    await expect(openAs('rafa', inADay())).rejects.toMatchObject(denied);

    for (const uid of MEMBERS) await finishAs(backend, reading, uid);
    const inAWeek = new Date(Date.now() + 7 * STEP_MS);
    await expect(openAs('rafa', inAWeek)).rejects.toMatchObject(denied);
    expect(await openAs('rafa', inADay())).toBe('ciclo-2');
    // Only once.
    await expect(openAs('julia', inADay())).rejects.toMatchObject(denied);
  });
});

describe('from round 3 on, only who finished the book before takes part', () => {
  /** Round 2 is being read, finished by everyone but Téo; round 3 is open. */
  async function gatedRound() {
    const backend = emptyClub();
    await soloRound(backend);
    // Round 2 is not gated: nobody finished round 1, and everyone answers.
    const second = await soloRound(backend, makeBook({ title: 'Segundo livro' }));
    for (const uid of MEMBERS.filter((member) => member !== 'teo')) {
      await finishAs(backend, second, uid);
    }
    const third = await openNominations(backend.admin, await cyclesOf(backend));
    return { backend, second, third };
  }

  it('keeps who did not finish it from nominating, so nominations close on time', async () => {
    const { backend, third } = await gatedRound();
    await expect(answerAs(backend, third, 'teo', null)).rejects.toMatchObject(denied);
    await expect(answerAs(backend, third, 'teo')).rejects.toMatchObject(denied);
    await answerAs(backend, third, 'rafa');
    await answerAs(backend, third, 'julia');
    for (const uid of ['bruno', 'lia', 'marina']) await answerAs(backend, third, uid, null);
    await settle(backend);
    const round = await cycleOf(backend, third);
    expect(round).toMatchObject({ status: 'nominating', responses: 5 });

    clockAt(round.nominationDeadline ?? new Date());
    await settle(backend);
    expect((await cycleOf(backend, third)).status).toBe('voting');
  });

  it('lets them vote once they finish it, and the winner replaces the book', async () => {
    const { backend, second, third } = await gatedRound();
    const rafa = `${await answerAs(backend, third, 'rafa')}`;
    const julia = `${await answerAs(backend, third, 'julia')}`;
    for (const uid of ['bruno', 'lia', 'marina']) await answerAs(backend, third, uid, null);
    clockAt((await cycleOf(backend, third)).nominationDeadline ?? new Date());
    await settle(backend);

    await expect(
      voteAs(backend, { cycleId: third, uid: 'teo', choices: [rafa, julia] }),
    ).rejects.toMatchObject(denied);
    // The book is still being read: Téo can still finish it.
    await finishAs(backend, second, 'teo');
    await voteAs(backend, { cycleId: third, uid: 'teo', choices: [rafa, julia] });
    await everyoneVotes(backend, third, {
      marina: [rafa, julia],
      rafa: [julia],
      julia: [rafa],
      bruno: [rafa, julia],
      lia: [julia, rafa],
    });
    await settle(backend);
    expect((await cycleOf(backend, third)).status).toBe('reading');
    expect((await cycleOf(backend, second)).status).toBe('finished');
  });
});

describe('the review before the vote', () => {
  it('stops for the organizer when a reading is nominated twice, then merges it', async () => {
    const backend = emptyClub();
    const cycleId = await openNominations(backend.admin, []);
    const dom = `${await answerAs(backend, cycleId, 'rafa', makeBook({ title: 'Dom Casmurro' }))}`;
    const twice = `${await answerAs(backend, cycleId, 'julia', makeBook({ title: 'Dom Casmurro, Machado' }))}`;
    const torto = `${await answerAs(backend, cycleId, 'teo', makeBook({ title: 'Torto Arado' }))}`;
    for (const uid of ['bruno', 'lia', 'marina']) await answerAs(backend, cycleId, uid, null);
    // Any member's device runs the check and records what it found.
    await settle(backend);
    let cycle = await cycleOf(backend, cycleId);
    expect(cycle.status).toBe('nominating');
    // Same title, one without the author: maybe the same work, so the organizer decides.
    expect(cycle.review?.conflicts).toEqual([
      {
        ids: [dom, twice],
        reason: 'Dúvida: Mesmo título, com autor diferente ou sem autor: Dom Casmurro.',
      },
    ]);

    await backend.admin.updateReview({ cycleId, groups: [], merged: { [twice]: dom } });
    await settle(backend);
    cycle = await cycleOf(backend, cycleId);
    expect(cycle.status).toBe('voting');
    expect(cycle.options).toEqual([dom, torto]);

    // Rafa nominated it first and votes as usual (never for it); Júlia's nomination
    // came later, so it already counts as her first choice: one more pick.
    await expect(
      voteAs(backend, { cycleId, uid: 'rafa', choices: [torto], countsFirst: false }),
    ).rejects.toMatchObject(denied);
    await voteAs(backend, { cycleId, uid: 'rafa', choices: [torto] });
    await voteAs(backend, { cycleId, uid: 'julia', choices: [torto], countsFirst: false });
    await expect(
      voteAs(backend, { cycleId, uid: 'teo', choices: [dom, torto], countsFirst: true }),
    ).rejects.toMatchObject(denied);
    await voteAs(backend, { cycleId, uid: 'teo', choices: [dom] });
    for (const uid of ['bruno', 'lia', 'marina']) {
      await voteAs(backend, { cycleId, uid, choices: [torto, dom] });
    }
    await settle(backend);

    cycle = await cycleOf(backend, cycleId);
    expect(cycle.results).toEqual({
      votes: { [dom]: 5, [torto]: 5 },
      firsts: { [dom]: 2, [torto]: 4 },
    });
    expect(cycle.winner?.nominationId).toBe(torto);
  });
});

describe('nominations opened while a book is being read', () => {
  const openNext = async (backend: DemoBackend) =>
    openNominations(backend.admin, await cyclesOf(backend));

  /** Round 1 is being read; the organizer opens round 2 before it opens by itself. */
  async function aheadOfTime() {
    const backend = emptyClub();
    const reading = await soloRound(backend);
    const next = await openNext(backend);
    return { backend, reading, next };
  }

  it('opens the next round and leaves the book as it is', async () => {
    const { backend, reading, next } = await aheadOfTime();
    expect(next).toBe('ciclo-2');
    expect((await cycleOf(backend, next)).status).toBe('nominating');
    expect((await cycleOf(backend, reading)).status).toBe('reading');
    await expect(openNext(backend)).rejects.toMatchObject({ code: 'election-in-progress' });
  });

  it('starts the book it chooses right away, ending the one being read', async () => {
    const { backend, reading, next } = await aheadOfTime();
    await choose(backend, next);
    expect((await cycleOf(backend, next)).status).toBe('reading');
    expect((await cycleOf(backend, reading)).status).toBe('finished');
    expect(await cyclesOf(backend)).toHaveLength(2);
  });

  it('keeps the book going once everyone finished it, until the round chooses another', async () => {
    const { backend, reading, next } = await aheadOfTime();
    for (const uid of MEMBERS) await finishAs(backend, reading, uid);
    await settle(backend);
    expect((await cycleOf(backend, reading)).status).toBe('reading');
    expect((await cycleOf(backend, next)).status).toBe('nominating');
    // The round was already open: everyone finishing opens no other.
    expect(await cyclesOf(backend)).toHaveLength(2);

    await choose(backend, next);
    expect((await cycleOf(backend, next)).status).toBe('reading');
    expect((await cycleOf(backend, reading)).status).toBe('finished');
  });

  it('lets only the organizer end the book by hand', async () => {
    const { backend, reading, next } = await aheadOfTime();
    for (const uid of MEMBERS) await finishAs(backend, reading, uid);
    backend.auth.signInAs('rafa');
    await expect(
      backend.flow.finishReading({ cycleId: reading, startNext: null }),
    ).rejects.toMatchObject(denied);
    backend.auth.signInAs('marina');

    await finishCurrentReading(backend.flow, await cyclesOf(backend));
    expect((await cycleOf(backend, reading)).status).toBe('finished');
    expect((await cycleOf(backend, next)).status).toBe('nominating');
  });

  it('keeps an early round nobody nominated in open until the organizer ends the book', async () => {
    const { backend, reading, next } = await aheadOfTime();
    for (const uid of MEMBERS) await answerAs(backend, next, uid, null);
    // Ending it now would leave the book with nothing coming after it.
    await expect(backend.admin.endEmptyRound(next)).rejects.toMatchObject(denied);

    for (const uid of MEMBERS) await finishAs(backend, reading, uid);
    await settle(backend);
    expect((await cycleOf(backend, reading)).status).toBe('reading');
    await expect(backend.admin.endEmptyRound(next)).rejects.toMatchObject(denied);

    await finishCurrentReading(backend.flow, await cyclesOf(backend));
    await backend.admin.endEmptyRound(next);
    expect(await openNext(backend)).toBe('ciclo-3');
  });
});

describe('a book chosen before the calendar, left waiting', () => {
  const chosen = (number: number, status: Cycle['status']) =>
    makeCycle({
      id: `ciclo-${String(number)}`,
      number,
      status,
      winner: {
        nominationId: `n${String(number)}`,
        book: makeBook({ title: `Livro ${String(number)}` }),
        method: 'votes',
        decidedAt: new Date(),
        drawnFrom: [],
      },
      readingStartedAt: status === 'upcoming' ? null : new Date(),
    });

  function clubWith(...cycles: Cycle[]) {
    const state = createEmptyDemoState();
    for (const cycle of cycles) state.cycles[cycle.id] = cycle;
    const backend = createDemoBackend({ state });
    backend.auth.signInAs('marina');
    return backend;
  }

  it('starts when the organizer ends the one being read, and only then', async () => {
    const backend = clubWith(chosen(1, 'reading'), chosen(2, 'upcoming'));
    backend.auth.signInAs('rafa');
    await expect(backend.flow.startReading('ciclo-2')).rejects.toMatchObject(denied);
    backend.auth.signInAs('marina');

    await finishCurrentReading(backend.flow, await cyclesOf(backend));
    expect((await cycleOf(backend, 'ciclo-1')).status).toBe('finished');
    expect((await cycleOf(backend, 'ciclo-2')).status).toBe('reading');
  });

  it('starts by itself with nothing being read', async () => {
    const backend = clubWith(chosen(1, 'finished'), chosen(2, 'upcoming'));
    await settle(backend);
    expect((await cycleOf(backend, 'ciclo-2')).status).toBe('reading');
  });
});

describe('finishCurrentReading', () => {
  it('has nothing to finish when no book is being read', async () => {
    const backend = emptyClub();
    await expect(finishCurrentReading(backend.flow, [])).rejects.toMatchObject({
      code: 'nothing-to-finish',
    });
  });

  it('opens the next round when none is open, with its deadline', async () => {
    const backend = emptyClub();
    const reading = await soloRound(backend);
    await finishCurrentReading(backend.flow, await cyclesOf(backend));
    expect((await cycleOf(backend, reading)).status).toBe('finished');
    const next = await cycleOf(backend, 'ciclo-2');
    expect(next.status).toBe('nominating');
    expect(next.nominationDeadline).not.toBeNull();
  });

  it("is the organizer's alone, even once everyone finished the book", async () => {
    const backend = emptyClub();
    const reading = await soloRound(backend);
    for (const uid of MEMBERS) await finishAs(backend, reading, uid);
    backend.auth.signInAs('rafa');
    await expect(finishCurrentReading(backend.flow, await cyclesOf(backend))).rejects.toMatchObject(
      denied,
    );
    backend.auth.signInAs('marina');
    expect((await cycleOf(backend, reading)).status).toBe('reading');
  });
});

describe('the duplicate check', () => {
  const nomination = (id: string, title: string) => ({ id, book: makeBook({ title }) });
  const LIST = [
    nomination('a', 'Dom Casmurro'),
    nomination('b', 'Dom Casmurro, Machado de Assis'),
    nomination('c', 'Vidas Secas'),
    nomination('gone', 'Dom Casmurro (edição antiga)'),
  ];

  async function check(cycle: Partial<Cycle>, unsure: ConflictGroup[], same: ConflictGroup[] = []) {
    const seen: string[][] = [];
    const recorded: ConflictGroup[][] = [];
    const flow = {
      recordReview: (_id: string, flags: readonly ConflictGroup[]) => {
        recorded.push([...flags]);
        return Promise.resolve();
      },
    } as unknown as FlowPort;
    const checker = {
      findDuplicates: (list: readonly { id: string }[]) => {
        seen.push(list.map(({ id }) => id));
        return Promise.resolve({ same, unsure });
      },
    };
    const step = { kind: 'check', cycle: makeCycle({ nominationIds: ['a', 'b', 'c'], ...cycle }) };
    await takeFlowStep(flow, step as FlowStep, {
      cycles: [],
      nominations: LIST,
      checker,
    });
    return { seen: seen[0], recorded: recorded[0] };
  }

  it('checks only what would be on the ballot', async () => {
    const { seen } = await check({ merged: { c: 'a' } }, []);
    // Not a nomination let go and gone from the list, nor one merged away.
    expect(seen).toEqual(['a', 'b']);
  });

  it('does not raise again a group already sorted out this round', async () => {
    const settled = { ids: ['a', 'b'], reason: 'Mesmo título.' };
    expect((await check({ flagged: ['a', 'b'] }, [settled])).recorded).toEqual([]);
    expect((await check({ flagged: ['a'] }, [settled])).recorded).toEqual([
      { ids: ['a', 'b'], reason: 'Dúvida: Mesmo título.' },
    ]);
  });

  it('only points the same work out: the organizer validates every group', async () => {
    const same = [{ ids: ['c', 'a'], reason: 'Mesma obra.' }];
    const unsure = [{ ids: ['b', 'd'], reason: 'Talvez.' }];
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const { recorded } = await check({ nominationIds: ids }, unsure, same);
    expect(recorded).toEqual([
      { ids: ['c', 'a'], reason: 'Certeza: Mesma obra.' },
      { ids: ['b', 'd'], reason: 'Dúvida: Talvez.' },
    ]);
  });
});
