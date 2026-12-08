import type { CSSProperties } from 'react';

import {
  MEETING_HOURS,
  overlapsOn,
  type AvailabilitySlot,
  type MemberAvailability,
  type Overlap,
} from '@/domain/availability';

import styles from './AvailabilityWeek.module.css';
import { cellOf, type Hold, type Part, type WeekPoint } from './calendar-edit';

/**
 * Where things go on the week and what the pointer is on. A column is the
 * meeting hours of its day, laid out in minutes from their start: CSS turns
 * them into lengths with `--hour`.
 */

/** The hours down the week, from the first to the last of the meeting hours. */
export const WEEK_HOURS = {
  first: MEETING_HOURS.start / 60,
  count: (MEETING_HOURS.end - MEETING_HOURS.start) / 60,
};

/** A stretch of a day's column, from a minute after midnight, so many minutes long. */
export function placed(from: number, length: number): CSSProperties {
  return { '--from': from - MEETING_HOURS.start, '--length': length } as CSSProperties;
}

/** The week's own lengths: its days across, for the grid's columns, and its hours down. */
export function weekStyle(days: readonly number[]): CSSProperties {
  return { '--days': days.length, '--hours': WEEK_HOURS.count } as CSSProperties;
}

/** The evening, where the week opens when nobody marked earlier. */
const EVENING_MINUTE = 18 * 60;

/**
 * The hour the week opens at, counted from its top: the one before the
 * earliest anyone marked, or before the evening.
 */
export function firstHourOf(slots: readonly AvailabilitySlot[]): number {
  const first = slots.reduce((earliest, slot) => Math.min(earliest, slot.start), EVENING_MINUTE);
  return Math.max(0, Math.floor(first / 60) - 1 - WEEK_HOURS.first);
}

/** The pointer on the week: the nearest day's column across, the minute down. */
export function pointOn(week: HTMLElement | null, x: number, y: number): WeekPoint | null {
  let nearest: { day: number; distance: number; rect: DOMRect } | null = null;
  for (const column of week?.querySelectorAll<HTMLElement>('[data-day]') ?? []) {
    const rect = column.getBoundingClientRect();
    const distance = Math.max(rect.left - x, x - rect.right, 0);
    if (!nearest || distance < nearest.distance) {
      nearest = { day: Number(column.dataset.day), distance, rect };
    }
  }
  if (!nearest || nearest.rect.height <= 0) return null;
  const { day, rect } = nearest;
  const hours = MEETING_HOURS.end - MEETING_HOURS.start;
  return { day, minute: MEETING_HOURS.start + ((y - rect.top) / rect.height) * hours };
}

/** A slot's edge resizes it when its grips are on; anywhere else moves it. */
function partOf(target: HTMLElement, grips: boolean): Part {
  const part = target.closest<HTMLElement>('[data-part]')?.dataset.part;
  return grips && (part === 'start' || part === 'end') ? part : 'body';
}

/**
 * What a press on `target` takes hold of: one of the member's slots or an
 * empty spot of a day; null off the days (on a card over them, say).
 * `gripsOn` says whose edges resize.
 */
export function holdAt(
  target: HTMLElement,
  at: WeekPoint,
  slots: readonly AvailabilitySlot[],
  gripsOn: (index: number) => boolean,
): Hold | null {
  const column = target.closest<HTMLElement>('[data-day]');
  if (!column) return null;
  const box = target.closest<HTMLElement>('[data-slot]');
  if (!box) return { kind: 'empty', day: Number(column.dataset.day), cell: cellOf(at.minute) };
  const index = Number(box.dataset.slot);
  const slot = slots[index];
  if (!slot) return null;
  return {
    kind: 'slot',
    index,
    part: partOf(target, gripsOn(index)),
    grab: at.minute - slot.start,
  };
}

/** Who else can on each day, stretch by stretch. */
export function overlapsByDay(
  days: readonly number[],
  others: readonly MemberAvailability[],
): ReadonlyMap<number, Overlap[]> {
  return new Map(days.map((day) => [day, overlapsOn(day, others)]));
}

/** Who else can at a spot of the week, if anyone. */
export function overlapAt(
  overlaps: ReadonlyMap<number, readonly Overlap[]>,
  at: WeekPoint | null,
): Overlap | null {
  if (!at) return null;
  const found = overlaps
    .get(at.day)
    ?.find(({ start, end }) => at.minute >= start && at.minute < end);
  return found ?? null;
}

/** Where a card about a stretch opens from the afternoon on: above its end. */
const LATE_MINUTE = 14 * 60;

/**
 * A card about a stretch of a day, opened beside its column on the side
 * with more room, and growing up from the afternoon on.
 */
export function besideDay(
  days: readonly number[],
  { day, start, end }: Pick<AvailabilitySlot, 'day' | 'start' | 'end'>,
): { className: string; style: CSSProperties } {
  const position = days.indexOf(day);
  const left = position > 0 && position >= (days.length - 1) / 2;
  return {
    className: [
      styles.beside,
      left ? styles.left : styles.right,
      start >= LATE_MINUTE ? styles.upward : styles.downward,
    ].join(' '),
    style: {
      '--position': position,
      '--from': start - MEETING_HOURS.start,
      '--to': end - MEETING_HOURS.start,
    } as CSSProperties,
  };
}
