import { describe, expect, it } from 'vitest';

import {
  alongside,
  bestTimes,
  clubMinuteOf,
  DAY_MARKS,
  decodeDays,
  encodeDays,
  firstOpenMinute,
  formatClock,
  MEETING_HOURS,
  meetingDays,
  momentOf,
  normalizeSlots,
  overlapsOn,
  parseClock,
  type AvailabilitySlot,
  type MeetingMode,
} from './availability';
import { clubDay, planReading, weekday } from './schedule';

/** A moment in Brasília time (UTC−3). */
const brt = (iso: string) => new Date(`${iso}-03:00`);

const DAY = clubDay(brt('2026-12-19T12:00:00'));

function slot(from: string, to: string, mode: MeetingMode = 'presencial', day = DAY) {
  return { day, start: parseClock(from) ?? -1, end: parseClock(to) ?? -1, mode };
}

describe('the meeting window', () => {
  it('runs from the day the last pages are due to the Sunday of the meeting', () => {
    // 98 pages from Monday 7 Dec: due Wednesday 16, meeting Sunday 20.
    const days = meetingDays(planReading(brt('2026-12-07T12:30:00'), 98));
    expect(days).toHaveLength(5);
    expect(days[0]).toBe(clubDay(brt('2026-12-16T12:00:00')));
    expect(weekday(days.at(-1) ?? 0)).toBe(6);
  });

  it('is the Sunday alone when the last pages fall on it', () => {
    // 72 pages: six days from Monday 7, due Sunday 13, the meeting the same day.
    expect(meetingDays(planReading(brt('2026-12-07T12:30:00'), 72))).toEqual([
      clubDay(brt('2026-12-13T12:00:00')),
    ]);
  });
});

describe('club time', () => {
  it('places minutes of a club day in Brasília, whatever the device', () => {
    expect(momentOf(DAY, 19 * 60 + 30)).toEqual(brt('2026-12-19T19:30:00'));
    expect(clubMinuteOf(brt('2026-12-19T23:45:00'))).toEqual({ day: DAY, minute: 23 * 60 + 45 });
  });

  it('opens days still ahead at 8:00, the rest of today from the next quarter hour, and no past day', () => {
    const now = brt('2026-12-19T14:07:00');
    expect(firstOpenMinute(DAY + 1, now)).toBe(8 * 60);
    expect(firstOpenMinute(DAY, now)).toBe(14 * 60 + 15);
    expect(firstOpenMinute(DAY, brt('2026-12-19T14:00:00'))).toBe(14 * 60 + 15);
    expect(firstOpenMinute(DAY - 1, now)).toBe(22 * 60);
  });

  it('keeps today to the meeting hours, from 8:00 to 22:00', () => {
    expect(MEETING_HOURS).toEqual({ start: 8 * 60, end: 22 * 60 });
    expect(firstOpenMinute(DAY, brt('2026-12-19T06:30:00'))).toBe(8 * 60);
    expect(firstOpenMinute(DAY, brt('2026-12-19T21:50:00'))).toBe(22 * 60);
    expect(firstOpenMinute(DAY, brt('2026-12-19T23:50:00'))).toBe(22 * 60);
  });
});

describe('the stored form', () => {
  it('keeps one mark per five minutes, only for days with something marked', () => {
    const days = encodeDays([slot('19:00', '20:00'), slot('20:00', '21:30', 'online')]);
    expect(Object.keys(days)).toEqual([String(DAY)]);
    const marks = days[String(DAY)] ?? '';
    expect(marks).toHaveLength(DAY_MARKS);
    expect(marks.slice(19 * 12, 20 * 12)).toBe('p'.repeat(12));
    expect(marks.slice(20 * 12, 21 * 12 + 6)).toBe('o'.repeat(18));
    expect(marks.replace(/[po]/g, '')).toHaveLength(DAY_MARKS - 30);
  });

  it('reads back the same slots, in order', () => {
    const slots: AvailabilitySlot[] = [
      slot('08:00', '09:00', 'online', DAY + 1),
      slot('19:00', '20:00'),
      slot('20:30', '22:00', 'online'),
    ];
    expect(decodeDays(encodeDays(slots))).toEqual([slots[1], slots[2], slots[0]]);
  });

  it('marks nothing outside the meeting hours, and reads nothing there', () => {
    const marks = encodeDays([slot('07:00', '09:00'), slot('21:30', '23:00', 'online')])[
      String(DAY)
    ];
    expect(marks?.slice(0, 8 * 12)).toBe('-'.repeat(8 * 12));
    expect(marks?.slice(22 * 12)).toBe('-'.repeat(2 * 12));
    expect(decodeDays({ [DAY]: marks })).toEqual([
      slot('08:00', '09:00'),
      slot('21:30', '22:00', 'online'),
    ]);
    expect(decodeDays({ [DAY]: 'p'.repeat(DAY_MARKS) })).toEqual([slot('08:00', '22:00')]);
  });

  it('lets a later slot win where two overlap, and joins touching ones of a kind', () => {
    expect(
      normalizeSlots([
        slot('18:00', '20:00'),
        slot('19:00', '19:30', 'online'),
        slot('20:00', '21:00'),
      ]),
    ).toEqual([slot('18:00', '19:00'), slot('19:00', '19:30', 'online'), slot('19:30', '21:00')]);
  });

  it('skips anything malformed', () => {
    const good = encodeDays([slot('19:00', '20:00')]);
    expect(decodeDays(null)).toEqual([]);
    expect(decodeDays('days')).toEqual([]);
    expect(
      decodeDays({ ...good, x: good[String(DAY)], [String(DAY + 1)]: 'p'.repeat(10), 3: 42 }),
    ).toEqual([slot('19:00', '20:00')]);
  });
});

describe('who can when', () => {
  const members = [
    { uid: 'rafa', slots: [slot('15:00', '19:00')] },
    { uid: 'julia', slots: [slot('14:00', '18:00'), slot('20:00', '21:00', 'online')] },
    { uid: 'teo', slots: [slot('16:00', '21:00', 'online')] },
  ];

  it('splits a day where people come and go', () => {
    expect(overlapsOn(DAY, members).map(({ start, end, people }) => [start, end, people])).toEqual([
      [14 * 60, 15 * 60, [{ uid: 'julia', mode: 'presencial' }]],
      [
        15 * 60,
        16 * 60,
        [
          { uid: 'rafa', mode: 'presencial' },
          { uid: 'julia', mode: 'presencial' },
        ],
      ],
      [
        16 * 60,
        18 * 60,
        [
          { uid: 'rafa', mode: 'presencial' },
          { uid: 'julia', mode: 'presencial' },
          { uid: 'teo', mode: 'online' },
        ],
      ],
      [
        18 * 60,
        19 * 60,
        [
          { uid: 'rafa', mode: 'presencial' },
          { uid: 'teo', mode: 'online' },
        ],
      ],
      [19 * 60, 20 * 60, [{ uid: 'teo', mode: 'online' }]],
      [
        20 * 60,
        21 * 60,
        [
          { uid: 'julia', mode: 'online' },
          { uid: 'teo', mode: 'online' },
        ],
      ],
    ]);
    expect(overlapsOn(DAY + 1, members)).toEqual([]);
  });

  it('puts first the hours most people can, longer first among equals', () => {
    const best = bestTimes([DAY, DAY + 1], members);
    expect(best.map(({ start, end, people }) => [start / 60, end / 60, people.length])).toEqual([
      [16, 18, 3],
      [15, 16, 2],
      [18, 19, 2],
    ]);
  });

  it('leaves out stretches under an hour or with one person', () => {
    const short = [
      { uid: 'rafa', slots: [slot('19:00', '19:45')] },
      { uid: 'julia', slots: [slot('19:00', '19:45'), slot('08:00', '12:00')] },
    ];
    expect(bestTimes([DAY], short)).toEqual([]);
  });

  it('says who else can during part of a slot, and which part', () => {
    expect(alongside(slot('17:00', '20:00'), members)).toEqual([
      { uid: 'rafa', slot: slot('17:00', '19:00') },
      { uid: 'julia', slot: slot('17:00', '18:00') },
      { uid: 'teo', slot: slot('17:00', '20:00', 'online') },
    ]);
  });
});

describe('clock text', () => {
  it('writes times as on a clock, the end of the day as 24:00', () => {
    expect(formatClock(9 * 60 + 5)).toBe('09:05');
    expect(formatClock(24 * 60)).toBe('24:00');
  });

  it('reads times typed in the usual ways, rounded to five minutes', () => {
    expect(parseClock('19:30')).toBe(19 * 60 + 30);
    expect(parseClock('19h30')).toBe(19 * 60 + 30);
    expect(parseClock('19h')).toBe(19 * 60);
    expect(parseClock(' 7 ')).toBe(7 * 60);
    expect(parseClock('1930')).toBe(19 * 60 + 30);
    expect(parseClock('730')).toBe(7 * 60 + 30);
    expect(parseClock('19:32')).toBe(19 * 60 + 30);
    expect(parseClock('24:00')).toBe(24 * 60);
  });

  it('refuses what is not a time', () => {
    for (const text of ['', 'noite', '19:60', '24:05', '25', '19:3', '1:2:3']) {
      expect(parseClock(text)).toBeNull();
    }
  });
});
