import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  firstOpenMinute,
  MEETING_HOURS,
  meetingDays,
  type AvailabilitySlot,
  type MemberAvailability,
} from '@/domain/availability';
import { clubDay, planOf, weekday } from '@/domain/schedule';
import type { CycleId } from '@/domain/types';
import { cycleOf, emptyClub, firstValue, soloRound } from '@/test/backend';
import { makeBook } from '@/test/factories';

import { createDemoBackend, createDemoState, type DemoBackend } from '.';

const denied = { code: 'permission-denied' };

/** A moment in Brasília time (UTC−3). */
const brt = (iso: string) => new Date(`${iso}-03:00`);

afterEach(() => {
  vi.useRealTimers();
});

/** A 98-page book chosen on Monday 7 Dec: due Wednesday 16, the meeting on Sunday 20. */
async function reading(pages: number | null = 98) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(brt('2026-12-07T15:00:00'));
  const backend = emptyClub();
  const cycleId = await soloRound(backend, makeBook({ pages }));
  return { backend, cycleId };
}

const WEDNESDAY = clubDay(brt('2026-12-16T12:00:00'));

const evening = (day = WEDNESDAY): AvailabilitySlot => ({
  day,
  start: 19 * 60,
  end: 21 * 60,
  mode: 'presencial',
});

async function saveAs(
  backend: DemoBackend,
  uid: string,
  cycleId: CycleId,
  slots: AvailabilitySlot[],
) {
  backend.auth.signInAs(uid);
  try {
    await backend.club.saveAvailability({ cycleId, uid, slots });
  } finally {
    backend.auth.signInAs('marina');
  }
}

function everyone(backend: DemoBackend, cycleId: CycleId) {
  return firstValue<MemberAvailability[]>((s) => backend.club.watchAvailability(cycleId, s));
}

describe('demo availability', () => {
  it('keeps each member’s times, for everyone to see', async () => {
    const { backend, cycleId } = await reading();
    await saveAs(backend, 'rafa', cycleId, [evening()]);
    await saveAs(backend, 'julia', cycleId, [{ ...evening(WEDNESDAY + 4), mode: 'online' }]);

    expect(await everyone(backend, cycleId)).toEqual([
      { uid: 'rafa', slots: [evening()] },
      { uid: 'julia', slots: [{ ...evening(WEDNESDAY + 4), mode: 'online' }] },
    ]);

    await saveAs(backend, 'rafa', cycleId, []);
    expect((await everyone(backend, cycleId))[0]).toEqual({ uid: 'rafa', slots: [] });
  });

  it('lets nobody mark for someone else', async () => {
    const { backend, cycleId } = await reading();
    backend.auth.signInAs('rafa');
    await expect(
      backend.club.saveAvailability({ cycleId, uid: 'julia', slots: [evening()] }),
    ).rejects.toMatchObject(denied);
  });

  it('takes only the days from the last pages to the meeting', async () => {
    const { backend, cycleId } = await reading();
    await expect(saveAs(backend, 'rafa', cycleId, [evening(WEDNESDAY - 1)])).rejects.toMatchObject(
      denied,
    );
    await expect(saveAs(backend, 'rafa', cycleId, [evening(WEDNESDAY + 5)])).rejects.toMatchObject(
      denied,
    );
  });

  it('waits for the page count, and closes with the reading', async () => {
    const unplanned = await reading(null);
    await expect(
      saveAs(unplanned.backend, 'rafa', unplanned.cycleId, [evening()]),
    ).rejects.toMatchObject(denied);

    const { backend, cycleId } = await reading();
    await backend.flow.finishAndOpenNext({ cycleId, nextNumber: 2, nominationDeadline: null });
    expect((await cycleOf(backend, cycleId)).status).toBe('finished');
    await expect(saveAs(backend, 'rafa', cycleId, [evening()])).rejects.toMatchObject(denied);
  });
});

describe('the demo’s meeting scenario', () => {
  it('opens a whole week ahead, with four members’ times in it', async () => {
    const now = new Date();
    const backend = createDemoBackend({ state: createDemoState(now, 'meeting') });
    backend.auth.signInAs('rafa');
    const reading = await cycleOf(backend, 'ciclo-3');
    const plan = planOf(reading);
    if (!plan) throw new Error('The meeting scenario has no reading plan.');

    const days = meetingDays(plan);
    expect(days.map(weekday)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(firstOpenMinute(days[0] ?? 0, now)).toBe(MEETING_HOURS.start);

    const marked = await everyone(backend, 'ciclo-3');
    expect(marked.map(({ uid }) => uid)).toEqual(['rafa', 'julia', 'teo', 'bruno']);
    expect(marked.every(({ slots }) => slots.every(({ day }) => days.includes(day)))).toBe(true);
  });
});
