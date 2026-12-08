import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { openingResults } from '@/domain/review';
import { planReading } from '@/domain/schedule';
import type { NominationId } from '@/domain/types';
import { endEmptyRound, openCycle } from '@/services/firebase/admin-writes';
import {
  closeVoting,
  declareWinner,
  finishAndOpenNext,
  finishReading,
  openRound,
  startReading,
  startVoting,
  recordReview,
  startReview,
} from '@/services/firebase/flow-writes';
import {
  answerNominationCall,
  markFinished,
  setReadingPages,
} from '@/services/firebase/member-writes';

import {
  admin,
  ALL_NOMINATIONS,
  ana,
  bia,
  bookFor,
  caio,
  createEnv,
  cycleData,
  CYCLE,
  dbAs,
  N_ADMIN,
  N_ANA,
  N_BIA,
  PAST,
  seedAllowlist,
  seedAnswered,
  seededResults,
  seedReading,
  seedTallying,
  seedVoting,
  withoutRules,
  type Persona,
} from './helpers';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

/** Caio is a regular member: nothing here relies on the organizer. */
const asCaio = () => dbAs(env, caio);

const openVote = (options: NominationId[]) =>
  startVoting(asCaio(), {
    cycleId: CYCLE,
    options,
    opening: openingResults(options, {}),
    votingDeadline: null,
  });

const CLEAR = { review: { ids: [], groups: [] } };

describe('the review, then the vote', () => {
  it('opens the list for the check once everyone answered', async () => {
    await seedAnswered(env, { responses: 3 });
    await assertFails(startReview(asCaio(), CYCLE));
    await seedAnswered(env);
    await assertSucceeds(startReview(asCaio(), CYCLE));
  });

  it('records the check once, then opens the vote if nothing was flagged', async () => {
    await seedAnswered(env);
    await assertFails(recordReview(asCaio(), CYCLE, []));
    await startReview(asCaio(), CYCLE);
    await assertFails(openVote(ALL_NOMINATIONS));
    await assertSucceeds(recordReview(asCaio(), CYCLE, []));
    await assertFails(recordReview(asCaio(), CYCLE, []));
    await assertSucceeds(openVote(ALL_NOMINATIONS));
  });

  it('waits for the organizer when the check flagged something', async () => {
    await seedAnswered(env, {
      review: { ids: [N_ANA, N_BIA], groups: [{ ids: [N_ANA, N_BIA], reason: 'Igual.' }] },
    });
    await assertFails(openVote(ALL_NOMINATIONS));
  });

  it('refuses a ballot that drops, adds or reorders nominations', async () => {
    await seedAnswered(env, CLEAR);
    await assertFails(openVote([N_ANA, N_BIA]));
    await assertFails(openVote([...ALL_NOMINATIONS, 'made-up']));
    await assertFails(openVote([N_BIA, N_ANA, N_ADMIN]));
  });

  it('stops while the club has no member count', async () => {
    await seedAnswered(env);
    await withoutRules(env, (db) => deleteDoc(doc(db, 'settings', 'club')));
    await assertFails(startReview(asCaio(), CYCLE));
  });
});

describe('closing the vote', () => {
  it('is up to any member once everyone voted', async () => {
    await seedVoting(env, { cycle: { ballots: 4 } });
    await assertSucceeds(closeVoting(asCaio(), CYCLE));
  });

  it('waits for everyone, unless there is a single nomination', async () => {
    await seedVoting(env, { cycle: { ballots: 3 } });
    await assertFails(closeVoting(asCaio(), CYCLE));

    await seedVoting(env, { options: [N_ANA], cycle: { ballots: 0 } });
    await assertSucceeds(closeVoting(asCaio(), CYCLE));
  });
});

describe('declaring the winner', () => {
  it('is up to any member, as long as it follows the rule', async () => {
    const seed = {
      votes: { [N_ANA]: 3, [N_BIA]: 1, [N_ADMIN]: 0 },
      firsts: { [N_ANA]: 2, [N_BIA]: 1, [N_ADMIN]: 0 },
    };
    await seedTallying(env, seed);
    const declare = (nominationId: NominationId) =>
      declareWinner(asCaio(), {
        cycleId: CYCLE,
        nominationId,
        book: bookFor(nominationId),
        method: 'votes',
        drawnFrom: [],
        results: seededResults(seed),
        replaces: null,
      });
    await assertFails(declare(N_BIA));
    await assertSucceeds(declare(N_ANA));
  });
});

describe('Acabei de ler!', () => {
  const finish = (persona: Persona, uid = persona.uid) =>
    markFinished(dbAs(env, persona), CYCLE, uid);

  it('counts each reader once, only for themselves, only while reading', async () => {
    await seedReading(env);
    await assertSucceeds(finish(ana));
    await assertFails(finish(ana));
    await assertFails(finish(bia, caio.uid));

    const cycle = await getDoc(doc(asCaio(), 'cycles', CYCLE));
    expect(cycle.get('finishedReaders')).toBe(1);

    await seedVoting(env);
    await assertFails(finish(caio));
  });

  it('shows the club who finished', async () => {
    await seedReading(env, [ana]);
    const readers = collection(dbAs(env, bia), 'cycles', CYCLE, 'readers');
    await assertSucceeds(getDoc(doc(readers, ana.uid)));
    const listed = await getDocs(readers);
    expect(listed.docs.map((reader) => reader.id)).toEqual([ana.uid]);
  });
});

const DAY_MS = 24 * 60 * 60 * 1000;
const aDayFromNow = () => new Date(Date.now() + DAY_MS);

/** The book of round 1, being read since `startedAt`, with a page count to plan by. */
async function seedPlannedReading(readers: Persona[], startedAt: Date, pages: number) {
  await seedReading(env, readers);
  await withoutRules(env, (db) =>
    updateDoc(doc(db, 'cycles', CYCLE), {
      readingStartedAt: Timestamp.fromDate(startedAt),
      'winner.book.pages': pages,
    }),
  );
  return planReading(startedAt, pages);
}

const statusOf = async (cycleId: string) =>
  (await getDoc(doc(asCaio(), 'cycles', cycleId))).get('status') as string;

describe('the round after the book', () => {
  it('opens by itself once everyone finished, and the book goes on', async () => {
    await seedReading(env, [admin, ana, bia, caio]);
    await assertSucceeds(openRound(asCaio(), { number: 2, nominationDeadline: aDayFromNow() }));
    expect([await statusOf(CYCLE), await statusOf('ciclo-2')]).toEqual(['reading', 'nominating']);
  });

  it('waits for everyone when the book has no page count', async () => {
    await seedReading(env, [ana, bia]);
    await assertFails(openRound(asCaio(), { number: 2, nominationDeadline: aDayFromNow() }));
  });

  it('closes nominations at noon on the Sunday of the meeting when it opens early', async () => {
    const plan = await seedPlannedReading([admin, ana, bia, caio], new Date(), 98);
    const input = (nominationDeadline: Date) => ({ number: 2, nominationDeadline });
    await assertFails(openRound(asCaio(), input(aDayFromNow())));
    await assertSucceeds(openRound(asCaio(), input(plan.nominationsClose)));
  });

  it('waits for the Saturday before the meeting', async () => {
    const plan = await seedPlannedReading([ana], new Date(), 98);
    await assertFails(
      openRound(asCaio(), { number: 2, nominationDeadline: plan.nominationsClose }),
    );
  });

  it('opens on its Saturday, with a day to nominate once that Sunday has passed', async () => {
    const plan = await seedPlannedReading([ana], new Date(Date.now() - 60 * DAY_MS), 12);
    await assertFails(
      openRound(asCaio(), { number: 2, nominationDeadline: plan.nominationsClose }),
    );
    await assertSucceeds(openRound(asCaio(), { number: 2, nominationDeadline: aDayFromNow() }));
  });

  it('is never opened twice, nor with the book ended by a member', async () => {
    await seedReading(env, [admin, ana, bia, caio]);
    const db = asCaio();
    await assertFails(
      updateDoc(doc(db, 'cycles', CYCLE), { status: 'finished', finishedAt: serverTimestamp() }),
    );
    await assertFails(finishReading(db, { cycleId: CYCLE, startNext: null }));
    const ended = { cycleId: CYCLE, nextNumber: 2, nominationDeadline: aDayFromNow() };
    await assertFails(finishAndOpenNext(db, ended));
    await assertFails(openRound(db, { number: 3, nominationDeadline: aDayFromNow() }));
    await assertSucceeds(openRound(db, { number: 2, nominationDeadline: aDayFromNow() }));
    await assertFails(openRound(db, { number: 2, nominationDeadline: aDayFromNow() }));
  });

  it('may be opened by the organizer at any time, and the book goes on', async () => {
    await seedReading(env, [ana]);
    const input = { number: 2, nominationDeadline: aDayFromNow() };
    await assertFails(openCycle(asCaio(), input));
    await assertSucceeds(openCycle(dbAs(env, admin), input));

    // Both move side by side: members answer the new round and keep finishing the book.
    const answer = { cycleId: 'ciclo-2', uid: bia.uid, answer: { kind: 'pass' as const } };
    await assertSucceeds(answerNominationCall(dbAs(env, bia), answer));
    await assertSucceeds(markFinished(dbAs(env, bia), CYCLE, bia.uid));
    expect(await statusOf(CYCLE)).toBe('reading');
  });

  it('lets the organizer end the book by hand, opening the round with it', async () => {
    await seedReading(env, [ana]);
    const ended = { cycleId: CYCLE, nextNumber: 2, nominationDeadline: aDayFromNow() };
    await assertSucceeds(finishAndOpenNext(dbAs(env, admin), ended));
    expect([await statusOf(CYCLE), await statusOf('ciclo-2')]).toEqual(['finished', 'nominating']);
  });
});

describe('deadlines', () => {
  it('opens the list once the nomination deadline passed, without waiting for everyone', async () => {
    await seedAnswered(env, { responses: 1, nominationIds: [N_ANA], nominationDeadline: PAST });
    await assertSucceeds(startReview(asCaio(), CYCLE));
  });

  it('keeps the list closed before the deadline', async () => {
    const future = Timestamp.fromDate(aDayFromNow());
    await seedAnswered(env, { responses: 1, nominationIds: [N_ANA], nominationDeadline: future });
    await assertFails(startReview(asCaio(), CYCLE));
  });

  it('closes the vote once its deadline passed, without waiting for everyone', async () => {
    await seedVoting(env, { cycle: { ballots: 1, votingDeadline: PAST } });
    await assertSucceeds(closeVoting(asCaio(), CYCLE));
  });

  it('opens the vote for a day past the nomination deadline, and no other time', async () => {
    const due = new Date(Date.now() - 60_000);
    await seedAnswered(env, {
      nominationDeadline: Timestamp.fromDate(due),
      review: { ids: [], groups: [] },
    });
    const open = (votingDeadline: Date | null) =>
      startVoting(asCaio(), {
        cycleId: CYCLE,
        options: ALL_NOMINATIONS,
        opening: openingResults(ALL_NOMINATIONS, {}),
        votingDeadline,
      });
    await assertFails(open(null));
    await assertFails(open(aDayFromNow()));
    await assertSucceeds(open(new Date(due.getTime() + DAY_MS)));
  });
});

describe('who takes part, from round 3 on', () => {
  /** Round 2's book is read; round 3 is open for nominations. */
  async function seedRoundThree(readers: Persona[]) {
    await seedAllowlist(env);
    await withoutRules(env, async (db) => {
      await setDoc(doc(db, 'cycles', 'ciclo-2'), cycleData({ number: 2, status: 'reading' }));
      for (const reader of readers) {
        await setDoc(doc(db, 'cycles', 'ciclo-2', 'readers', reader.uid), {});
      }
      await setDoc(doc(db, 'cycles', 'ciclo-3'), cycleData({ number: 3 }));
    });
  }

  const pass = (persona: Persona) =>
    answerNominationCall(dbAs(env, persona), {
      cycleId: 'ciclo-3',
      uid: persona.uid,
      answer: { kind: 'pass' },
    });

  it('lets only who finished the book before nominate', async () => {
    await seedRoundThree([ana]);
    await assertFails(pass(bia));
    await assertSucceeds(pass(ana));
  });

  it('lets everyone take part in the rounds before', async () => {
    await seedAllowlist(env);
    await withoutRules(env, (db) => setDoc(doc(db, 'cycles', CYCLE), cycleData()));
    const answer = { cycleId: CYCLE, uid: bia.uid, answer: { kind: 'pass' as const } };
    await assertSucceeds(answerNominationCall(dbAs(env, bia), answer));
  });
});

describe('the page count', () => {
  /** Ana nominated the book being read. */
  async function seedOwnReading(pages?: number) {
    await seedReading(env);
    await withoutRules(env, async (db) => {
      await setDoc(doc(db, 'cycles', CYCLE, 'answers', ana.uid), { nominationId: N_ANA });
      if (pages) await updateDoc(doc(db, 'cycles', CYCLE), { 'winner.book.pages': pages });
    });
  }

  it('is added by whoever nominated the book, when it is missing', async () => {
    await seedOwnReading();
    await assertFails(setReadingPages(dbAs(env, bia), CYCLE, 98));
    await assertFails(setReadingPages(dbAs(env, ana), CYCLE, 0));
    await assertSucceeds(setReadingPages(dbAs(env, ana), CYCLE, 98));
    // Once there, it sets the calendar: only the organizer changes it.
    await assertFails(setReadingPages(dbAs(env, ana), CYCLE, 120));
  });

  it('is set or corrected by the organizer at any time', async () => {
    await seedOwnReading(98);
    await assertSucceeds(setReadingPages(dbAs(env, admin), CYCLE, 120));
    await assertFails(setReadingPages(dbAs(env, admin), CYCLE, 20_000));
  });

  it('may come with a nomination', async () => {
    await seedAllowlist(env);
    await withoutRules(env, (db) => setDoc(doc(db, 'cycles', CYCLE), cycleData()));
    // The counts the rules refuse are with the rest of the book's fields, in
    // nominations.test.ts: the app refuses them before sending.
    const book = { ...bookFor(N_BIA), pages: 212 };
    const answer = { cycleId: CYCLE, uid: bia.uid, answer: { kind: 'nominate' as const, book } };
    await assertSucceeds(answerNominationCall(dbAs(env, bia), answer));
  });
});

describe('a book chosen before the calendar, left waiting', () => {
  const NEXT = 'ciclo-2';
  const CHOSEN = {
    status: 'upcoming',
    responses: 4,
    nominationIds: [N_BIA],
    options: [N_BIA],
    winner: {
      nominationId: N_BIA,
      book: bookFor(N_BIA),
      method: 'unopposed',
      decidedAt: Timestamp.now(),
      drawnFrom: [],
    },
  };

  const seedNext = (cycle: Record<string, unknown> = {}) =>
    withoutRules(env, (db) => setDoc(doc(db, 'cycles', NEXT), cycleData({ number: 2, ...cycle })));

  it('waits while the one before is read, and starts with it when the organizer ends it', async () => {
    await seedReading(env, [ana, bia]);
    await seedNext(CHOSEN);
    await assertFails(startReading(asCaio(), NEXT));
    await assertFails(finishReading(asCaio(), { cycleId: CYCLE, startNext: NEXT }));
    await assertSucceeds(finishReading(dbAs(env, admin), { cycleId: CYCLE, startNext: NEXT }));
    expect([await statusOf(CYCLE), await statusOf(NEXT)]).toEqual(['finished', 'reading']);
  });

  it('starts once nothing is being read, as it is: only the status and the time change', async () => {
    await seedReading(env);
    await seedNext(CHOSEN);
    await finishReading(dbAs(env, admin), { cycleId: CYCLE, startNext: null });
    const next = doc(asCaio(), 'cycles', NEXT);
    const started = { status: 'reading', readingStartedAt: serverTimestamp() };
    await assertFails(updateDoc(next, { ...started, finishedReaders: 4 }));
    await assertFails(updateDoc(next, { ...started, 'winner.nominationId': N_ANA }));
    await assertFails(updateDoc(next, { status: 'reading', readingStartedAt: PAST }));
    await assertSucceeds(updateDoc(next, started));
  });
});

describe('a round nobody nominated in, opened while the book is read', () => {
  it('stays open until the book before it ends', async () => {
    await seedReading(env);
    await withoutRules(env, (db) =>
      setDoc(doc(db, 'cycles', 'ciclo-2'), cycleData({ number: 2, responses: 4 })),
    );
    await assertFails(endEmptyRound(dbAs(env, admin), 'ciclo-2'));
    await withoutRules(env, (db) =>
      updateDoc(doc(db, 'cycles', CYCLE), { status: 'finished', finishedAt: Timestamp.now() }),
    );
    await assertSucceeds(endEmptyRound(dbAs(env, admin), 'ciclo-2'));
  });
});
