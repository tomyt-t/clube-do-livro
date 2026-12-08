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
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

import {
  DAY_MARKS,
  MEETING_HOURS,
  SLOT_MINUTES,
  type AvailabilitySlot,
} from '@/domain/availability';
import { clubDay } from '@/domain/schedule';
import { saveAvailability } from '@/services/firebase/member-writes';

import {
  ana,
  bia,
  createEnv,
  CYCLE,
  dbAs,
  guestDb,
  seedReading,
  stranger,
  withoutRules,
  type Persona,
} from './helpers';

// Members say when they can meet to close the book being read: each writes
// only their own, for the days from its last pages to its meeting, and
// everyone reads everyone's.

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
});

afterAll(async () => {
  await env.cleanup();
});

/** A moment in Brasília time (UTC−3). */
const brt = (iso: string) => new Date(`${iso}-03:00`);

/** 98 pages from Monday 7 Dec: the last ones due Wednesday 16, the meeting Sunday 20. */
const DUE = clubDay(brt('2026-12-16T12:00:00'));
const MEETING = clubDay(brt('2026-12-20T12:00:00'));

async function seedPlanned(changes: Record<string, unknown> = {}, pages: number | null = 98) {
  await seedReading(env);
  await withoutRules(env, async (db) => {
    await updateDoc(doc(db, 'cycles', CYCLE), {
      readingStartedAt: Timestamp.fromDate(brt('2026-12-07T15:00:00')),
      'winner.book.pages': pages,
      ...changes,
    });
  });
}

beforeEach(async () => {
  await env.clearFirestore();
  await seedPlanned();
});

const evening = (day: number, mode: AvailabilitySlot['mode'] = 'presencial') => ({
  day,
  start: 19 * 60,
  end: 21 * 60,
  mode,
});

const saveAs = (persona: Persona, slots: AvailabilitySlot[]) =>
  saveAvailability(dbAs(env, persona), CYCLE, persona.uid, slots);

const rawAs = (persona: Persona, data: unknown, uid = persona.uid) =>
  setDoc(doc(dbAs(env, persona), 'cycles', CYCLE, 'availability', uid), data as object);

/** Marks before the meeting hours, and after them: always none. */
const BEFORE = MEETING_HOURS.start / SLOT_MINUTES;
const AFTER = DAY_MARKS - MEETING_HOURS.end / SLOT_MINUTES;

/** A day's marks: `mark` all through the meeting hours, none outside them. */
const marks = (mark = 'p') =>
  `${'-'.repeat(BEFORE)}${mark.repeat(DAY_MARKS - BEFORE - AFTER)}${'-'.repeat(AFTER)}`;

const markedAt = (day: string, index: number, mark: string) =>
  `${day.slice(0, index)}${mark}${day.slice(index + 1)}`;

describe('a member’s availability', () => {
  it('is written by the member, any day of the window, and rewritten', async () => {
    await assertSucceeds(saveAs(ana, [evening(DUE)]));
    await assertSucceeds(
      saveAs(ana, [
        evening(DUE),
        evening(DUE + 2, 'online'),
        { ...evening(MEETING), start: MEETING_HOURS.start, end: MEETING_HOURS.end },
      ]),
    );
    await assertSucceeds(saveAs(ana, []));
  });

  it('takes every day of the window at once', async () => {
    const days = Object.fromEntries(
      Array.from({ length: MEETING - DUE + 1 }, (_, index) => [String(DUE + index), marks('o')]),
    );
    await assertSucceeds(rawAs(ana, { days }));
  });

  it('is not written for someone else, nor by guests or strangers', async () => {
    await assertFails(rawAs(ana, { days: {} }, bia.uid));
    await assertFails(rawAs(stranger, { days: {} }));
    await assertFails(
      setDoc(doc(guestDb(env), 'cycles', CYCLE, 'availability', ana.uid), { days: {} }),
    );
  });

  it('is not deleted: an empty week says the same', async () => {
    await assertSucceeds(saveAs(ana, [evening(DUE)]));
    await assertFails(deleteDoc(doc(dbAs(env, ana), 'cycles', CYCLE, 'availability', ana.uid)));
  });

  it('is read by every member, and by nobody else', async () => {
    await assertSucceeds(saveAs(ana, [evening(DUE)]));
    await assertSucceeds(getDoc(doc(dbAs(env, bia), 'cycles', CYCLE, 'availability', ana.uid)));
    await assertSucceeds(getDocs(collection(dbAs(env, bia), 'cycles', CYCLE, 'availability')));
    await assertFails(getDocs(collection(dbAs(env, stranger), 'cycles', CYCLE, 'availability')));
    await assertFails(getDocs(collection(guestDb(env), 'cycles', CYCLE, 'availability')));
  });
});

describe('the shape of a member’s availability', () => {
  it('is the days alone', async () => {
    await assertFails(rawAs(ana, { days: {}, note: 'só à noite' }));
    await assertFails(rawAs(ana, {}));
    await assertFails(rawAs(ana, { days: 'sábado' }));
    await assertFails(rawAs(ana, { days: [marks()] }));
  });

  it('is one mark per five minutes, none, in person or online', async () => {
    const day = String(DUE);
    await assertSucceeds(rawAs(ana, { days: { [day]: markedAt(marks('-'), BEFORE, 'o') } }));
    await assertFails(rawAs(ana, { days: { [day]: marks().slice(1) } }));
    await assertFails(rawAs(ana, { days: { [day]: `${marks()}-` } }));
    await assertFails(rawAs(ana, { days: { [day]: marks('P') } }));
    await assertFails(rawAs(ana, { days: { [day]: markedAt(marks(), BEFORE, 'x') } }));
    await assertFails(rawAs(ana, { days: { [day]: 42 } }));
  });

  it('is marked only in the meeting hours, from 8:00 to 22:00', async () => {
    const day = String(DUE);
    await assertSucceeds(rawAs(ana, { days: { [day]: marks('o') } }));
    await assertFails(rawAs(ana, { days: { [day]: markedAt(marks(), 0, 'p') } }));
    await assertFails(rawAs(ana, { days: { [day]: markedAt(marks(), BEFORE - 1, 'p') } }));
    await assertFails(rawAs(ana, { days: { [day]: markedAt(marks(), DAY_MARKS - AFTER, 'o') } }));
    await assertFails(rawAs(ana, { days: { [day]: markedAt(marks(), DAY_MARKS - 1, 'o') } }));
  });

  it('keeps to the days from the last pages to the meeting', async () => {
    await assertFails(saveAs(ana, [evening(DUE - 1)]));
    await assertFails(saveAs(ana, [evening(MEETING + 1)]));
    await assertFails(rawAs(ana, { days: { sabado: marks() } }));
    await assertFails(rawAs(ana, { days: { [`${String(DUE)}.0`]: marks() } }));
  });
});

describe('when availability can be given', () => {
  it('waits for the page count', async () => {
    await env.clearFirestore();
    await seedPlanned({}, null);
    await assertFails(saveAs(ana, [evening(DUE)]));
  });

  it('ends with the reading', async () => {
    await env.clearFirestore();
    await seedPlanned({ status: 'finished' });
    await assertFails(saveAs(ana, [evening(DUE)]));
  });
});
