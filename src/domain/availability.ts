import { clubDay, noonOf, type ReadingPlan } from './schedule';
import type { MemberId } from './types';

/**
 * When each member can meet to close the book being read, and how: in
 * person or online. Everyone sees everyone's, to find a time that suits the
 * most people. Times are the club's (Brasília, UTC−3): a club day (see
 * `clubDay`) and minutes after its midnight.
 *
 * Nothing here decides the meeting yet: the reading's calendar still puts
 * it on the Sunday (see `planReading`). No deadline to mark, no quorum.
 */

export type MeetingMode = 'presencial' | 'online';

export const MEETING_MODES: readonly MeetingMode[] = ['presencial', 'online'];

/** A stretch of one day a member can meet, from `start` to `end` minutes after midnight. */
export interface AvailabilitySlot {
  /** A club day (see `clubDay`). */
  day: number;
  start: number;
  end: number;
  mode: MeetingMode;
}

export interface MemberAvailability {
  uid: MemberId;
  slots: readonly AvailabilitySlot[];
}

export const DAY_MINUTES = 24 * 60;
/** Times are kept to 5 minutes: typed times round to it. */
export const SLOT_MINUTES = 5;
/** Dragging on the calendar moves in quarters of an hour. */
export const SNAP_MINUTES = 15;
/** A new slot made with a click, without dragging. */
export const DEFAULT_SLOT_MINUTES = 60;

/**
 * The hours a meeting can be marked in, in minutes after midnight: from 8:00
 * to 22:00. The rules check the same hours (`isDayMarks` in firestore.rules):
 * change both together.
 */
export const MEETING_HOURS = { start: 8 * 60, end: 22 * 60 } as const;

const HOUR_MS = 60 * 60 * 1000;

/**
 * The days the closing meeting can be on: from the day the book's last pages
 * are due to the Sunday of its meeting (see `planReading`). The one place
 * that says so, here and in `isAvailability` (firestore.rules).
 */
export function meetingDays(plan: ReadingPlan): number[] {
  const first = clubDay(plan.due);
  const last = clubDay(plan.meeting);
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/** The moment a minute of a club day is. */
export function momentOf(day: number, minute: number): Date {
  return new Date(noonOf(day).getTime() + ((minute - 12 * 60) / 60) * HOUR_MS);
}

/** Where `moment` falls on the club's calendar. */
export function clubMinuteOf(moment: Date): { day: number; minute: number } {
  const day = clubDay(moment);
  return { day, minute: Math.floor((moment.getTime() - momentOf(day, 0).getTime()) / 60_000) };
}

/** `minute`, kept to the meeting hours. */
function withinHours(minute: number): number {
  return Math.min(Math.max(minute, MEETING_HOURS.start), MEETING_HOURS.end);
}

/**
 * The first minute of a day that can still be marked, on the dragging step:
 * the start of the meeting hours on a day to come, their end on one gone by.
 * Nobody marks the past.
 */
export function firstOpenMinute(day: number, now: Date): number {
  const today = clubMinuteOf(now);
  if (day > today.day) return MEETING_HOURS.start;
  if (day < today.day) return MEETING_HOURS.end;
  return withinHours(Math.ceil((today.minute + 1) / SNAP_MINUTES) * SNAP_MINUTES);
}

// ----------------------------------------------------------------- stored form

/**
 * How a day is stored: one mark per 5 minutes from midnight, `-` for none,
 * `p` in person, `o` online (288 marks), and none outside the meeting hours.
 * Days with nothing marked are left out. `isAvailability` in firestore.rules
 * checks exactly this.
 */
export type StoredDays = Record<string, string>;

export const DAY_MARKS = DAY_MINUTES / SLOT_MINUTES;
const NONE = '-';
const MARK: Record<MeetingMode, string> = { presencial: 'p', online: 'o' };
const DAY_PATTERN = new RegExp(`^[-po]{${String(DAY_MARKS)}}$`);
/** A stretch of the same mark: one slot. */
const RUN = /p+|o+/g;

/** The mark a minute falls on, kept to the meeting hours. */
function markIndex(minute: number): number {
  return Math.round(withinHours(minute) / SLOT_MINUTES);
}

/** The stored form, within the meeting hours. Where slots overlap, the later one wins. */
export function encodeDays(slots: readonly AvailabilitySlot[]): StoredDays {
  const days = new Map<number, string[]>();
  for (const slot of slots) {
    const marks = days.get(slot.day) ?? Array.from({ length: DAY_MARKS }, () => NONE);
    marks.fill(MARK[slot.mode], markIndex(slot.start), markIndex(slot.end));
    days.set(slot.day, marks);
  }
  const marked = [...days]
    .filter(([, marks]) => marks.some((mark) => mark !== NONE))
    .sort(([a], [b]) => a - b);
  return Object.fromEntries(marked.map(([day, marks]) => [String(day), marks.join('')]));
}

function isDayMarks(marks: unknown): marks is string {
  return typeof marks === 'string' && DAY_PATTERN.test(marks);
}

/**
 * One stored day's slots within the meeting hours; none if the day or its
 * marks are malformed.
 */
function decodeDay(key: string, marks: unknown): AvailabilitySlot[] {
  const day = Number(key);
  if (!Number.isInteger(day) || !isDayMarks(marks)) return [];
  const first = markIndex(MEETING_HOURS.start);
  const hours = marks.slice(first, markIndex(MEETING_HOURS.end));
  return [...hours.matchAll(RUN)].map((run) => ({
    day,
    start: (first + run.index) * SLOT_MINUTES,
    end: (first + run.index + run[0].length) * SLOT_MINUTES,
    mode: run[0].startsWith(MARK.presencial) ? 'presencial' : 'online',
  }));
}

/** Slots back from the stored form, in order; anything malformed is skipped. */
export function decodeDays(days: unknown): AvailabilitySlot[] {
  if (typeof days !== 'object' || days === null) return [];
  return sortSlots(Object.entries(days).flatMap(([key, marks]) => decodeDay(key, marks)));
}

function sortSlots(slots: AvailabilitySlot[]): AvailabilitySlot[] {
  return slots.sort((a, b) => a.day - b.day || a.start - b.start);
}

/**
 * Slots as they will be stored: on 5-minute marks, within the meeting hours,
 * without overlaps. Touching slots of the same kind become one; where slots of
 * different kinds overlap, the later one wins.
 */
export function normalizeSlots(slots: readonly AvailabilitySlot[]): AvailabilitySlot[] {
  return decodeDays(encodeDays(slots));
}

// ---------------------------------------------------------------- who can when

export interface Presence {
  uid: MemberId;
  mode: MeetingMode;
}

/** A stretch of a day when the same people can meet. */
export interface Overlap {
  day: number;
  start: number;
  end: number;
  people: Presence[];
}

/** Who can meet when on `day`: only the stretches someone can, in order. */
export function overlapsOn(day: number, members: readonly MemberAvailability[]): Overlap[] {
  const slots = members.flatMap(({ uid, slots: own }) =>
    own.filter((slot) => slot.day === day && slot.end > slot.start).map((slot) => ({ uid, slot })),
  );
  const edges = [...new Set(slots.flatMap(({ slot }) => [slot.start, slot.end]))].sort(
    (a, b) => a - b,
  );
  const overlaps: Overlap[] = [];
  edges.slice(0, -1).forEach((start, index) => {
    const end = edges[index + 1] ?? start;
    const people = slots
      .filter(({ slot }) => slot.start <= start && slot.end >= end)
      .map(({ uid, slot }) => ({ uid, mode: slot.mode }));
    if (people.length === 0) return;
    const last = overlaps.at(-1);
    if (last?.end === start && samePeople(last.people, people)) last.end = end;
    else overlaps.push({ day, start, end, people });
  });
  return overlaps;
}

function samePeople(a: readonly Presence[], b: readonly Presence[]): boolean {
  const key = (people: readonly Presence[]) =>
    people
      .map(({ uid, mode }) => `${uid}:${mode}`)
      .sort()
      .join();
  return key(a) === key(b);
}

/** A member who can during part of a slot, and which part. */
export interface Alongside {
  uid: MemberId;
  slot: AvailabilitySlot;
}

/** Who else can during `slot`, for how much of it and how. */
export function alongside(
  slot: AvailabilitySlot,
  members: readonly MemberAvailability[],
): Alongside[] {
  return members.flatMap(({ uid, slots }) =>
    slots
      .filter((own) => own.day === slot.day && own.start < slot.end && own.end > slot.start)
      .map((own) => ({
        uid,
        slot: { ...own, start: Math.max(own.start, slot.start), end: Math.min(own.end, slot.end) },
      })),
  );
}

/** Shorter than this, a stretch is not a time to meet. */
export const SHORTEST_MEETING_MINUTES = 60;

/**
 * Where to look first: the stretches of at least an hour that most people
 * can make, longer first among equals, then the earliest. Only stretches two
 * or more people can make.
 */
export function bestTimes(
  days: readonly number[],
  members: readonly MemberAvailability[],
  limit = 3,
): Overlap[] {
  return days
    .flatMap((day) => overlapsOn(day, members))
    .filter(
      ({ start, end, people }) => people.length >= 2 && end - start >= SHORTEST_MEETING_MINUTES,
    )
    .sort(
      (a, b) =>
        b.people.length - a.people.length ||
        b.end - b.start - (a.end - a.start) ||
        a.day - b.day ||
        a.start - b.start,
    )
    .slice(0, limit);
}

// ------------------------------------------------------------------ clock text

/** "19:30"; the end of the day is "24:00". */
export function formatClock(minute: number): string {
  const hours = Math.floor(minute / 60);
  return `${String(hours).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

/**
 * A typed time ("19:30", "19h30", "19h", "1930", "7"), rounded to 5
 * minutes; null if it is not one. Digits alone suit a phone's number pad.
 */
export function parseClock(text: string): number | null {
  const match = /^\s*(\d{1,2})\s*(?:[:hH.]?\s*([0-5]\d))?\s*[hH]?\s*$/.exec(text);
  if (!match) return null;
  const minute = Number(match[1]) * 60 + Number(match[2] ?? '0');
  return minute > DAY_MINUTES ? null : Math.round(minute / SLOT_MINUTES) * SLOT_MINUTES;
}
