import {
  DEFAULT_SLOT_MINUTES,
  MEETING_HOURS,
  normalizeSlots,
  SLOT_MINUTES,
  SNAP_MINUTES,
  type AvailabilitySlot,
  type MeetingMode,
} from '@/domain/availability';

/**
 * What editing on the week does to a member's slots, apart from the screen.
 * Every edit stays inside its day's meeting hours and never starts before
 * the day opens (`EarliestOn`: the start of those hours, or now on today's
 * column); dragging lands on quarter hours.
 */

/** The last minute a slot can reach. */
const LATEST = MEETING_HOURS.end;

/** The first minute of a club day that can still be marked (see `firstOpenMinute`). */
export type EarliestOn = (day: number) => number;

/** A spot on the week: a club day and minutes after its midnight. */
export interface WeekPoint {
  day: number;
  minute: number;
}

/** A drag over empty quarter hours of one day, from the cell it began on to the one it is on. */
export interface Stroke {
  day: number;
  from: number;
  to: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** The quarter hour a minute falls in, within the meeting hours: the cell under the pointer. */
export function cellOf(minute: number): number {
  const first = MEETING_HOURS.start / SNAP_MINUTES;
  return clamp(Math.floor(minute / SNAP_MINUTES), first, LATEST / SNAP_MINUTES - 1);
}

/** The nearest quarter hour within the meeting hours, for edges and moves. */
export function snapped(minute: number): number {
  return clamp(Math.round(minute / SNAP_MINUTES) * SNAP_MINUTES, MEETING_HOURS.start, LATEST);
}

/**
 * The slot a stroke draws, both cells included, as in a calendar app. A
 * stroke on one cell was a click: an hour from there. Null when nothing of
 * it is left after the day opens.
 */
export function drawnSlot(
  { day, from, to }: Stroke,
  mode: MeetingMode,
  earliestOn: EarliestOn,
): AvailabilitySlot | null {
  const start = Math.max(Math.min(from, to) * SNAP_MINUTES, earliestOn(day));
  const drawn =
    from === to ? start + DEFAULT_SLOT_MINUTES : (Math.max(from, to) + 1) * SNAP_MINUTES;
  const end = Math.min(Math.max(drawn, start + SNAP_MINUTES), LATEST);
  return end - start >= SNAP_MINUTES ? { day, start, end, mode } : null;
}

/** `slot` taken to start at `to`, the same length; unchanged when it does not fit that day. */
export function movedSlot(
  slot: AvailabilitySlot,
  to: WeekPoint,
  earliestOn: EarliestOn,
): AvailabilitySlot {
  const length = slot.end - slot.start;
  const earliest = earliestOn(to.day);
  if (earliest > LATEST - length) return slot;
  const start = clamp(to.minute, earliest, LATEST - length);
  return { ...slot, day: to.day, start, end: start + length };
}

/**
 * `slot` with its start or end dragged to `minute`, at least a quarter hour
 * long. A start already in the past may stay there.
 */
export function resizedSlot(
  slot: AvailabilitySlot,
  edge: 'start' | 'end',
  minute: number,
  earliestOn: EarliestOn,
): AvailabilitySlot {
  if (edge === 'end') {
    return { ...slot, end: clamp(snapped(minute), slot.start + SNAP_MINUTES, LATEST) };
  }
  const lowest = Math.min(earliestOn(slot.day), slot.start);
  return { ...slot, start: clamp(snapped(minute), lowest, slot.end - SNAP_MINUTES) };
}

/** `slot` from a typed `start`; one past its end keeps the slot's length, within the meeting hours. */
export function startingAt(slot: AvailabilitySlot, start: number): AvailabilitySlot {
  const end = start < slot.end ? slot.end : Math.min(start + (slot.end - slot.start), LATEST);
  return { ...slot, start, end: Math.max(end, start + SLOT_MINUTES) };
}

function covers(slot: AvailabilitySlot, part: AvailabilitySlot): boolean {
  return slot.day === part.day && slot.start <= part.start && slot.end >= part.end;
}

/**
 * The slots with `changed` in place of the one at `index` (or added, when
 * null), as they will be stored: the changed one wins over any it covers,
 * and joins a touching one of the same kind. `at` is where it ended up.
 */
export function withSlot(
  slots: readonly AvailabilitySlot[],
  index: number | null,
  changed: AvailabilitySlot,
): { slots: AvailabilitySlot[]; at: number | null } {
  const others = slots.filter((_, position) => position !== index);
  const next = normalizeSlots([...others, changed]);
  const at = next.findIndex((slot) => slot.mode === changed.mode && covers(slot, changed));
  return { slots: next, at: at === -1 ? null : at };
}

export function withoutSlot(slots: readonly AvailabilitySlot[], index: number): AvailabilitySlot[] {
  return slots.filter((_, position) => position !== index);
}

// ------------------------------------------------------------ adding by hand

/** The evening a slot added from the list goes to first. */
const EVENING = { start: 19 * 60, end: 21 * 60 };

function isFree(slot: AvailabilitySlot, slots: readonly AvailabilitySlot[]): boolean {
  return slots.every(
    (own) => own.day !== slot.day || own.end <= slot.start || own.start >= slot.end,
  );
}

/** Every hour still open on the days, on quarter hours, in order. */
function openHours(
  days: readonly number[],
  mode: MeetingMode,
  earliestOn: EarliestOn,
): AvailabilitySlot[] {
  return days.flatMap((day) => {
    const first = earliestOn(day) / SNAP_MINUTES;
    const count = Math.max((LATEST - DEFAULT_SLOT_MINUTES) / SNAP_MINUTES - first + 1, 0);
    return Array.from({ length: count }, (_, index) => {
      const start = (first + index) * SNAP_MINUTES;
      return { day, start, end: start + DEFAULT_SLOT_MINUTES, mode };
    });
  });
}

/**
 * Where a slot added from the list goes: the first open evening (19:00 to
 * 21:00) of the meeting's days, or else the first open hour.
 */
export function suggestedSlot(
  days: readonly number[],
  slots: readonly AvailabilitySlot[],
  mode: MeetingMode,
  earliestOn: EarliestOn,
): AvailabilitySlot | null {
  const evenings = days.map((day) => ({
    day,
    start: Math.max(EVENING.start, earliestOn(day)),
    end: EVENING.end,
    mode,
  }));
  const evening = evenings.find(
    (slot) => slot.end - slot.start >= DEFAULT_SLOT_MINUTES && isFree(slot, slots),
  );
  return evening ?? openHours(days, mode, earliestOn).find((slot) => isFree(slot, slots)) ?? null;
}

// ------------------------------------------------------------- the keyboard

/** What each arrow does to a focused slot: a quarter hour up or down, a day left or right. */
const ARROWS: Partial<Record<string, { minutes: number } | { days: number }>> = {
  ArrowUp: { minutes: -SNAP_MINUTES },
  ArrowDown: { minutes: SNAP_MINUTES },
  ArrowLeft: { days: -1 },
  ArrowRight: { days: 1 },
};

const REMOVE_KEYS = new Set(['Delete', 'Backspace']);

/**
 * What a key does to a focused slot: arrows move it (with Shift, up and down
 * move its end), Delete removes it. Null for other keys.
 */
export function keyedSlot(
  key: { key: string; shiftKey: boolean },
  slot: AvailabilitySlot,
  days: readonly number[],
  earliestOn: EarliestOn,
): AvailabilitySlot | 'remove' | null {
  if (REMOVE_KEYS.has(key.key)) return 'remove';
  const step = ARROWS[key.key];
  if (!step) return null;
  if ('days' in step) {
    const day = days[days.indexOf(slot.day) + step.days];
    return day === undefined ? slot : movedSlot(slot, { day, minute: slot.start }, earliestOn);
  }
  return key.shiftKey
    ? resizedSlot(slot, 'end', slot.end + step.minutes, earliestOn)
    : movedSlot(slot, { day: slot.day, minute: slot.start + step.minutes }, earliestOn);
}

// --------------------------------------------------------------- the pointer

/** Which part of a slot a pointer took: its body moves it, its edges resize it. */
export type Part = 'body' | 'start' | 'end';

/** What a press on the week took hold of. */
export type Hold =
  | { kind: 'empty'; day: number; cell: number }
  | {
      kind: 'slot';
      index: number;
      part: Part;
      /** Minutes between the slot's start and where it was taken. */
      grab: number;
    };

/** A drag under way: a new slot being drawn, or one of the member's being moved or resized. */
export type Drag =
  { kind: 'draw'; stroke: Stroke } | { kind: 'edit'; index: number; preview: AvailabilitySlot };

/** Where a drag that took `hold` is, with the pointer at `to`. */
export function dragOf(
  hold: Hold,
  to: WeekPoint,
  slots: readonly AvailabilitySlot[],
  earliestOn: EarliestOn,
): Drag | null {
  if (hold.kind === 'empty') {
    return { kind: 'draw', stroke: { day: hold.day, from: hold.cell, to: cellOf(to.minute) } };
  }
  const slot = slots[hold.index];
  if (!slot) return null;
  const preview =
    hold.part === 'body'
      ? movedSlot(slot, { day: to.day, minute: snapped(to.minute - hold.grab) }, earliestOn)
      : resizedSlot(slot, hold.part, to.minute, earliestOn);
  return { kind: 'edit', index: hold.index, preview };
}

/** The member's slots as a drag shows them: the one being edited where it would land, or a new one being drawn. */
export function dragView(
  drag: Drag | null,
  slots: readonly AvailabilitySlot[],
  mode: MeetingMode,
  earliestOn: EarliestOn,
): { slots: readonly AvailabilitySlot[]; lifted: number | null; ghost: AvailabilitySlot | null } {
  if (drag?.kind === 'draw') {
    return { slots, lifted: null, ghost: drawnSlot(drag.stroke, mode, earliestOn) };
  }
  if (!drag) return { slots, lifted: null, ghost: null };
  const shown = slots.map((slot, index) => (index === drag.index ? drag.preview : slot));
  return { slots: shown, lifted: drag.index, ghost: null };
}

export function sameSlot(a: AvailabilitySlot, b: AvailabilitySlot): boolean {
  return a.mode === b.mode && covers(a, b) && covers(b, a);
}
