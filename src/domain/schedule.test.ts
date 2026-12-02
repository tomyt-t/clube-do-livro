import { describe, expect, it } from 'vitest';

import {
  clubDay,
  mayTakePart,
  nominationDeadlineFor,
  planReading,
  progressOf,
  readingDays,
  votingDeadlineFor,
  weekday,
} from './schedule';

/** A moment in Brasília time (UTC−3). */
const brt = (iso: string) => new Date(`${iso}-03:00`);

describe('the club calendar', () => {
  it('counts days and weekdays in Brasília time', () => {
    // 23:30 on a Monday in Brasília is already Tuesday in UTC.
    const lateMonday = brt('2026-12-07T23:30:00');
    expect(weekday(clubDay(lateMonday))).toBe(0);
    expect(weekday(clubDay(brt('2026-12-06T12:00:00')))).toBe(6);
  });

  it('reads 12 pages a day, rounding up', () => {
    expect(readingDays(98)).toBe(9);
    expect(readingDays(96)).toBe(8);
    expect(readingDays(1)).toBe(1);
  });
});

describe('planReading', () => {
  it('counts from the Monday at noon and meets on the Sunday after the last pages', () => {
    const plan = planReading(brt('2026-12-07T12:30:00'), 98);
    expect(plan.start).toEqual(brt('2026-12-07T12:00:00'));
    expect(plan.due).toEqual(brt('2026-12-16T12:00:00'));
    expect(plan.meeting).toEqual(brt('2026-12-20T12:00:00'));
    expect(plan.nominationsOpen).toEqual(brt('2026-12-19T12:00:00'));
    expect(plan.nominationsClose).toEqual(brt('2026-12-20T12:00:00'));
    expect(plan.votingClose).toEqual(brt('2026-12-21T12:00:00'));
  });

  it('starts counting on the next Monday when the book was chosen early', () => {
    const sundayEvening = planReading(brt('2026-12-06T18:00:00'), 98);
    expect(sundayEvening.start).toEqual(brt('2026-12-07T12:00:00'));
    const wednesday = planReading(brt('2026-12-02T10:00:00'), 98);
    expect(wednesday.start).toEqual(brt('2026-12-07T12:00:00'));
  });

  it('starts that same Monday when the vote closed late on it', () => {
    expect(planReading(brt('2026-12-07T20:00:00'), 98).start).toEqual(brt('2026-12-07T12:00:00'));
  });

  it('meets on the very Sunday the last pages are due', () => {
    const plan = planReading(brt('2026-12-07T12:00:00'), 72);
    expect(plan.due).toEqual(brt('2026-12-13T12:00:00'));
    expect(plan.meeting).toEqual(brt('2026-12-13T12:00:00'));
  });
});

describe('deadlines', () => {
  const plan = planReading(brt('2026-12-07T12:00:00'), 98);

  it('closes nominations at noon on the Sunday of the meeting, however early they opened', () => {
    expect(nominationDeadlineFor(plan, brt('2026-12-15T09:00:00'))).toEqual(plan.nominationsClose);
    expect(nominationDeadlineFor(plan, brt('2026-12-19T12:00:00'))).toEqual(plan.nominationsClose);
  });

  it('gives a day when there is no plan, or the Sunday has passed', () => {
    const openedAt = brt('2026-12-20T15:00:00');
    expect(nominationDeadlineFor(plan, openedAt)).toEqual(brt('2026-12-21T15:00:00'));
    expect(nominationDeadlineFor(null, openedAt)).toEqual(brt('2026-12-21T15:00:00'));
  });

  it('closes voting a day after nominations were due to', () => {
    expect(votingDeadlineFor(plan.nominationsClose)).toEqual(plan.votingClose);
  });
});

describe('progressOf', () => {
  const plan = planReading(brt('2026-12-07T12:00:00'), 98);

  it('says where the reading should be', () => {
    expect(progressOf(plan, brt('2026-12-09T13:00:00'))).toEqual({ day: 3, days: 9, page: 36 });
  });

  it('waits for the count to start, and stops at the last page', () => {
    expect(progressOf(plan, brt('2026-12-07T08:00:00'))).toEqual({ day: 0, days: 9, page: 0 });
    expect(progressOf(plan, brt('2027-01-30T12:00:00'))).toEqual({ day: 9, days: 9, page: 98 });
  });
});

describe('mayTakePart', () => {
  it('lets everyone take part before the gated round, then only who finished the book', () => {
    expect(mayTakePart({ number: 2 }, false)).toBe(true);
    expect(mayTakePart({ number: 3 }, false)).toBe(false);
    expect(mayTakePart({ number: 3 }, true)).toBe(true);
  });
});
