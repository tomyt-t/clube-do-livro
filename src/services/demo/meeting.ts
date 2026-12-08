import {
  encodeDays,
  meetingDays,
  parseClock,
  type AvailabilitySlot,
  type MeetingMode,
} from '@/domain/availability';
import { clubDay, PAGES_PER_DAY, planOf, weekday } from '@/domain/schedule';
import type { Cycle, MemberId } from '@/domain/types';

import type { DemoState } from './state';

/**
 * The book being read has just the pages to be due on the Monday after this
 * week, so its closing meeting can be on any day of the next one, Monday to
 * Sunday: the calendar shows a whole week, all of it still ahead.
 */
function pagesDueNextMonday(startedAt: Date, now: Date): number {
  const start = clubDay(startedAt);
  const anchor = start + ((7 - weekday(start)) % 7);
  const today = clubDay(now);
  const nextMonday = today + 7 - weekday(today);
  return (nextMonday - anchor) * PAGES_PER_DAY;
}

type Times = [weekday: number, from: string, to: string, mode: MeetingMode];

/** When four members can meet, from Monday (0) to Sunday (6); Marina and Lia have not said yet. */
const MARKED: Record<MemberId, Times[]> = {
  rafa: [
    [0, '19:00', '22:00', 'online'],
    [1, '19:00', '22:00', 'online'],
    [3, '19:00', '22:00', 'online'],
    [5, '15:00', '19:00', 'presencial'],
    [6, '10:00', '13:00', 'presencial'],
  ],
  julia: [
    [2, '19:30', '22:00', 'presencial'],
    [4, '18:00', '22:00', 'presencial'],
    [5, '14:00', '18:00', 'presencial'],
    [6, '16:00', '20:00', 'online'],
  ],
  teo: [
    [1, '20:00', '22:00', 'online'],
    [5, '16:00', '21:00', 'presencial'],
    [6, '10:00', '12:00', 'online'],
  ],
  bruno: [
    [0, '18:30', '21:00', 'online'],
    [3, '19:00', '21:30', 'online'],
    [5, '15:30', '18:30', 'presencial'],
    [6, '17:00', '21:00', 'online'],
  ],
};

/** Gives the book being read its page count, and four members' availability for its meeting. */
export function seedMeeting(state: DemoState, cycle: Cycle, now: Date) {
  if (!cycle.winner || !cycle.readingStartedAt) return;
  cycle.winner.book = {
    ...cycle.winner.book,
    pages: pagesDueNextMonday(cycle.readingStartedAt, now),
  };
  const plan = planOf(cycle);
  if (!plan) return;
  const days = meetingDays(plan);
  const slotOf = ([index, from, to, mode]: Times): AvailabilitySlot => ({
    day: days[index] ?? days[0] ?? 0,
    start: parseClock(from) ?? 0,
    end: parseClock(to) ?? 0,
    mode,
  });
  state.availability[cycle.id] = Object.fromEntries(
    Object.entries(MARKED).map(([uid, times]) => [uid, encodeDays(times.map(slotOf))]),
  );
}
