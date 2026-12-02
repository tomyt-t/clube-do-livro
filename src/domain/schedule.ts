import type { Cycle } from './types';

/**
 * The club's calendar. A book is read at 12 pages a day, counted from the
 * Monday at noon after it is chosen; the meeting is on the first Sunday on
 * or after the day the last pages are due (that Sunday itself if they are
 * due on a Sunday). Nominations for the next book open at noon on the
 * Saturday before the meeting and close at noon on the Sunday of the
 * meeting; voting closes at noon on the Monday, when the next book starts.
 * Those times are the latest each step can happen: a step ends sooner once
 * everyone has done their part.
 *
 * Times are the club's, in Brasília (UTC−3, no daylight saving). The rules
 * (`firestore.rules`, `meetingDay`) do the same sums.
 */

export const PAGES_PER_DAY = 12;
export const MAX_PAGES = 10_000;
/** Who has not finished the book being read neither nominates nor votes, from this round on. */
export const FIRST_GATED_ROUND = 3;
/** How long a step takes when the reading has no page count to plan by. */
export const STEP_MS = 24 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
/** Brasília is three hours behind UTC all year. */
const OFFSET_MS = 3 * HOUR_MS;
const NOON_MS = 12 * HOUR_MS;

/** Days since 1 Jan 1970, as the club's calendar counts them. */
export function clubDay(at: Date): number {
  return Math.floor((at.getTime() - OFFSET_MS) / DAY_MS);
}

/** 0 for Monday up to 6 for Sunday (1 Jan 1970 was a Thursday). */
export function weekday(day: number): number {
  return (((day + 3) % 7) + 7) % 7;
}

/** Noon, club time, on a club day. */
export function noonOf(day: number): Date {
  return new Date(day * DAY_MS + NOON_MS + OFFSET_MS);
}

export function isPageCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_PAGES;
}

/** Days a book takes at the club's pace. */
export function readingDays(pages: number): number {
  return Math.ceil(pages / PAGES_PER_DAY);
}

export interface ReadingPlan {
  pages: number;
  /** When the count starts: the first Monday, at noon, on or after the day the book started. */
  start: Date;
  /** The day the last pages are due (noon). */
  due: Date;
  meeting: Date;
  /** The latest moments of the next round: nominations open, close, and voting closes. */
  nominationsOpen: Date;
  nominationsClose: Date;
  votingClose: Date;
}

/** The plan of a book that started on `startedAt` and has `pages` pages. */
export function planReading(startedAt: Date, pages: number): ReadingPlan {
  const startDay = clubDay(startedAt);
  const anchor = startDay + ((7 - weekday(startDay)) % 7);
  const dueDay = anchor + readingDays(pages);
  const meetingDay = dueDay + (6 - weekday(dueDay));
  return {
    pages,
    start: noonOf(anchor),
    due: noonOf(dueDay),
    meeting: noonOf(meetingDay),
    nominationsOpen: noonOf(meetingDay - 1),
    nominationsClose: noonOf(meetingDay),
    votingClose: noonOf(meetingDay + 1),
  };
}

/** The plan of the book a cycle chose, once it is being read and its pages are known. */
export function planOf(cycle: Pick<Cycle, 'readingStartedAt' | 'winner'>): ReadingPlan | null {
  const pages = cycle.winner?.book.pages ?? null;
  if (!cycle.readingStartedAt || !isPageCount(pages)) return null;
  return planReading(cycle.readingStartedAt, pages);
}

/**
 * When nominations close for a round opened at `openedAt` after a book with
 * this plan: noon on the Sunday of the meeting. A day after opening when
 * there is no plan (the book has no page count), or when that Sunday has
 * already passed.
 */
export function nominationDeadlineFor(plan: ReadingPlan | null, openedAt: Date): Date {
  const close = plan?.nominationsClose;
  return close && close.getTime() > openedAt.getTime()
    ? close
    : new Date(openedAt.getTime() + STEP_MS);
}

/** Voting always closes a day after nominations were due to. */
export function votingDeadlineFor(nominationDeadline: Date): Date {
  return new Date(nominationDeadline.getTime() + STEP_MS);
}

export interface Progress {
  /** 0 before the count starts, then 1, 2... up to the last day. */
  day: number;
  days: number;
  /** The page everyone should have reached by now, at the club's pace. */
  page: number;
}

/** Where the reading should be by `now`. */
export function progressOf(plan: ReadingPlan, now: Date = new Date()): Progress {
  const days = readingDays(plan.pages);
  const elapsed = now.getTime() - plan.start.getTime();
  if (elapsed < 0) return { day: 0, days, page: 0 };
  const day = Math.min(Math.floor(elapsed / DAY_MS) + 1, days);
  return { day, days, page: Math.min(day * PAGES_PER_DAY, plan.pages) };
}

/**
 * Whether a member may nominate or vote in a round: from the gated round
 * on, only who marked the book before it as finished.
 */
export function mayTakePart(round: Pick<Cycle, 'number'>, finishedBookBefore: boolean): boolean {
  return round.number < FIRST_GATED_ROUND || finishedBookBefore;
}
