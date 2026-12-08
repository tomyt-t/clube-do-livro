import { describe, expect, it } from 'vitest';

import { MEETING_HOURS, parseClock, type MeetingMode } from '@/domain/availability';

import {
  cellOf,
  dragOf,
  dragView,
  drawnSlot,
  keyedSlot,
  movedSlot,
  resizedSlot,
  startingAt,
  suggestedSlot,
  withoutSlot,
  withSlot,
  type EarliestOn,
} from './calendar-edit';

const DAY = 20_000;
const DAYS = [DAY, DAY + 1, DAY + 2];

function slot(from: string, to: string, mode: MeetingMode = 'presencial', day = DAY) {
  return { day, start: parseClock(from) ?? -1, end: parseClock(to) ?? -1, mode };
}

const at = (time: string) => parseClock(time) ?? -1;
/** Every day open from the start of the meeting hours, 8:00. */
const open: EarliestOn = () => MEETING_HOURS.start;
/** A day whose meeting hours are over. */
const over: EarliestOn = () => MEETING_HOURS.end;
/** Today (DAY) is open from 14:00; the days after, all day. */
const afternoon: EarliestOn = (day) => (day === DAY ? at('14:00') : 0);

describe('drawing a slot', () => {
  it('covers the cells dragged over, both ends included, either way', () => {
    const stroke = { day: DAY, from: cellOf(at('19:00')), to: cellOf(at('20:40')) };
    expect(drawnSlot(stroke, 'online', open)).toEqual(slot('19:00', '20:45', 'online'));
    const upward = { ...stroke, from: stroke.to, to: stroke.from };
    expect(drawnSlot(upward, 'online', open)).toEqual(slot('19:00', '20:45', 'online'));
  });

  it('marks an hour on a click', () => {
    const cell = cellOf(at('19:10'));
    expect(drawnSlot({ day: DAY, from: cell, to: cell }, 'presencial', open)).toEqual(
      slot('19:00', '20:00'),
    );
    const late = cellOf(at('21:50'));
    expect(drawnSlot({ day: DAY, from: late, to: late }, 'presencial', open)).toEqual(
      slot('21:45', '22:00'),
    );
  });

  it('keeps to the meeting hours, from 8:00 to 22:00', () => {
    const stroke = { day: DAY, from: cellOf(at('06:00')), to: cellOf(at('23:30')) };
    expect(drawnSlot(stroke, 'online', open)).toEqual(slot('08:00', '22:00', 'online'));
  });

  it('starts no earlier than the day opens, and gives up on a day gone by', () => {
    const stroke = { day: DAY, from: cellOf(at('13:00')), to: cellOf(at('13:20')) };
    expect(drawnSlot(stroke, 'presencial', afternoon)).toEqual(slot('14:00', '14:15'));
    expect(drawnSlot(stroke, 'presencial', over)).toBeNull();
  });
});

describe('moving and resizing', () => {
  const evening = slot('19:00', '21:00');

  it('moves a slot whole, inside its day and after the day opens', () => {
    expect(movedSlot(evening, { day: DAY + 1, minute: at('20:00') }, open)).toEqual(
      slot('20:00', '22:00', 'presencial', DAY + 1),
    );
    expect(movedSlot(evening, { day: DAY, minute: at('21:00') }, open)).toEqual(
      slot('20:00', '22:00'),
    );
    expect(movedSlot(evening, { day: DAY, minute: at('06:00') }, open)).toEqual(
      slot('08:00', '10:00'),
    );
    expect(movedSlot(evening, { day: DAY, minute: at('10:00') }, afternoon)).toEqual(
      slot('14:00', '16:00'),
    );
  });

  it('stays put where it does not fit', () => {
    expect(movedSlot(evening, { day: DAY, minute: 0 }, () => at('21:00'))).toBe(evening);
  });

  it('resizes either edge on quarter hours, at least a quarter hour long', () => {
    expect(resizedSlot(evening, 'end', at('22:07'), open)).toEqual(slot('19:00', '22:00'));
    expect(resizedSlot(evening, 'end', at('18:00'), open)).toEqual(slot('19:00', '19:15'));
    expect(resizedSlot(evening, 'start', at('17:52'), open)).toEqual(slot('17:45', '21:00'));
    expect(resizedSlot(evening, 'start', at('23:00'), open)).toEqual(slot('20:45', '21:00'));
  });

  it('resizes no further than the meeting hours', () => {
    expect(resizedSlot(evening, 'end', at('23:30'), open)).toEqual(slot('19:00', '22:00'));
    expect(resizedSlot(evening, 'start', at('06:00'), open)).toEqual(slot('08:00', '21:00'));
  });

  it('keeps a start already in the past, but pulls none into it', () => {
    const started = slot('13:00', '15:00');
    expect(resizedSlot(started, 'start', at('12:00'), afternoon)).toEqual(started);
    expect(resizedSlot(evening, 'start', at('12:00'), afternoon)).toEqual(slot('14:00', '21:00'));
  });

  it('keeps the length when a typed start passes the end, up to 22:00', () => {
    expect(startingAt(evening, at('20:00'))).toEqual(slot('20:00', '21:00'));
    expect(startingAt(evening, at('21:00'))).toEqual(slot('21:00', '22:00'));
    expect(startingAt(evening, at('21:55'))).toEqual(slot('21:55', '22:00'));
  });
});

describe('changing the list', () => {
  const slots = [slot('10:00', '12:00'), slot('19:00', '21:00', 'online')];

  it('adds a slot and says where it went', () => {
    const { slots: next, at: index } = withSlot(slots, null, slot('15:00', '16:00'));
    expect(next).toEqual([slots[0], slot('15:00', '16:00'), slots[1]]);
    expect(index).toBe(1);
  });

  it('joins a touching slot of the same kind', () => {
    const { slots: next, at: index } = withSlot(slots, null, slot('12:00', '13:00'));
    expect(next).toEqual([slot('10:00', '13:00'), slots[1]]);
    expect(index).toBe(0);
  });

  it('lets the changed slot win over one it covers', () => {
    const { slots: next, at: index } = withSlot(slots, 0, slot('18:00', '20:00'));
    expect(next).toEqual([slot('18:00', '20:00'), slot('20:00', '21:00', 'online')]);
    expect(index).toBe(0);
  });

  it('removes a slot', () => {
    expect(withoutSlot(slots, 0)).toEqual([slots[1]]);
  });
});

describe('a suggested slot', () => {
  it('takes the first free evening', () => {
    const taken = [slot('19:30', '20:30')];
    expect(suggestedSlot(DAYS, taken, 'online', open)).toEqual(
      slot('19:00', '21:00', 'online', DAY + 1),
    );
  });

  it('takes the rest of tonight when there is an hour of it', () => {
    expect(suggestedSlot(DAYS, [], 'presencial', () => at('19:45'))).toEqual(
      slot('19:45', '21:00'),
    );
  });

  it('falls back on the first free hour, and on nothing when every hour is gone', () => {
    const lastDay = [DAY + 2];
    const evening = [slot('19:00', '21:00', 'presencial', DAY + 2)];
    expect(suggestedSlot(lastDay, evening, 'presencial', open)).toEqual(
      slot('08:00', '09:00', 'presencial', DAY + 2),
    );
    expect(suggestedSlot(lastDay, [], 'presencial', over)).toBeNull();
  });
});

describe('keys on a focused slot', () => {
  const evening = slot('19:00', '21:00');
  const press = (key: string, shiftKey = false) => ({ key, shiftKey });

  it('moves it a quarter hour with the arrows, and resizes it with Shift', () => {
    expect(keyedSlot(press('ArrowDown'), evening, DAYS, open)).toEqual(slot('19:15', '21:15'));
    expect(keyedSlot(press('ArrowUp'), evening, DAYS, open)).toEqual(slot('18:45', '20:45'));
    expect(keyedSlot(press('ArrowDown', true), evening, DAYS, open)).toEqual(
      slot('19:00', '21:15'),
    );
    expect(keyedSlot(press('ArrowUp', true), evening, DAYS, open)).toEqual(slot('19:00', '20:45'));
  });

  it('takes it to the next or previous day, and no further than the window', () => {
    expect(keyedSlot(press('ArrowRight'), evening, DAYS, open)).toEqual(
      slot('19:00', '21:00', 'presencial', DAY + 1),
    );
    expect(keyedSlot(press('ArrowLeft'), evening, DAYS, open)).toBe(evening);
  });

  it('removes it with Delete or Backspace, and ignores other keys', () => {
    expect(keyedSlot(press('Delete'), evening, DAYS, open)).toBe('remove');
    expect(keyedSlot(press('Backspace'), evening, DAYS, open)).toBe('remove');
    expect(keyedSlot(press('a'), evening, DAYS, open)).toBeNull();
  });
});

describe('a drag', () => {
  const slots = [slot('19:00', '21:00')];

  it('draws from an empty spot', () => {
    const hold = { kind: 'empty' as const, day: DAY, cell: cellOf(at('09:00')) };
    const drag = dragOf(hold, { day: DAY + 2, minute: at('10:20') }, slots, open);
    expect(drag).toEqual({
      kind: 'draw',
      stroke: { day: DAY, from: cellOf(at('09:00')), to: cellOf(at('10:20')) },
    });
    expect(dragView(drag, slots, 'online', open)).toEqual({
      slots,
      lifted: null,
      ghost: slot('09:00', '10:30', 'online'),
    });
  });

  it('moves a slot by where it was taken, to the day under the pointer', () => {
    const hold = { kind: 'slot' as const, index: 0, part: 'body' as const, grab: 30 };
    const drag = dragOf(hold, { day: DAY + 1, minute: at('16:40') }, slots, open);
    const preview = slot('16:15', '18:15', 'presencial', DAY + 1);
    expect(drag).toEqual({ kind: 'edit', index: 0, preview });
    expect(dragView(drag, slots, 'online', open)).toEqual({
      slots: [preview],
      lifted: 0,
      ghost: null,
    });
  });

  it('resizes by an edge, on its own day', () => {
    const hold = { kind: 'slot' as const, index: 0, part: 'end' as const, grab: 0 };
    expect(dragOf(hold, { day: DAY + 2, minute: at('22:00') }, slots, open)).toEqual({
      kind: 'edit',
      index: 0,
      preview: slot('19:00', '22:00'),
    });
  });

  it('lets go of a slot that is gone', () => {
    const hold = { kind: 'slot' as const, index: 3, part: 'body' as const, grab: 0 };
    expect(dragOf(hold, { day: DAY, minute: 0 }, slots, open)).toBeNull();
  });
});
