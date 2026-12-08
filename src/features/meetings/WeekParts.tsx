import type { CSSProperties, KeyboardEvent } from 'react';

import { MEETING_HOURS, type AvailabilitySlot, type Overlap } from '@/domain/availability';
import type { MemberId } from '@/domain/types';
import { cx } from '@/ui/cx';

import styles from './AvailabilityWeek.module.css';
import { dayHead, MODES, shortSpanOf, slotName } from './labels';
import { besideDay, placed, WEEK_HOURS } from './week-layout';

/** Where the club's clock is: a club day and minutes after its midnight. */
interface Today {
  day: number;
  minute: number;
}

interface DayHeadsProps {
  days: readonly number[];
  today: number;
  /** The day the reading's calendar puts the meeting on. */
  meetingDay: number;
}

/** The days across the top: weekday, date, and which one the meeting is on now. */
export function DayHeads({ days, today, meetingDay }: DayHeadsProps) {
  return (
    <div className={styles.heads} aria-hidden="true">
      <span />
      {days.map((day) => {
        const { weekday, number } = dayHead(day);
        return (
          <span
            key={day}
            className={cx(styles.head, day === today && styles.today, day < today && styles.gone)}
          >
            <span className={styles.weekday}>{weekday.replace('.', '')}</span>
            <span className={styles.number}>{number}</span>
            {day === meetingDay && <span className={styles.tag}>reunião</span>}
          </span>
        );
      })}
    </div>
  );
}

const HOURS = Array.from({ length: WEEK_HOURS.count }, (_, index) => WEEK_HOURS.first + index);

/** The hours down the side, each at the top of its row. */
export function HourMarks() {
  return (
    <div className={styles.hours} aria-hidden="true">
      {HOURS.map((hour, row) => (
        <span key={hour} className={styles.hour} style={{ '--at': row } as CSSProperties}>
          {hour}h
        </span>
      ))}
    </div>
  );
}

/** Others who can then: the larger their share of the club, the darker. */
function Shade({ overlap, othersCount }: { overlap: Overlap; othersCount: number }) {
  const { start, end, people } = overlap;
  const share = Math.min(people.length / Math.max(othersCount, 1), 1);
  const style = { ...placed(start, end - start), '--share': share } as CSSProperties;
  return (
    <div className={styles.shade} style={style}>
      {end - start >= 30 && <span className={styles.count}>{people.length}</span>}
    </div>
  );
}

interface SlotBoxProps {
  slot: AvailabilitySlot;
  index: number;
  selected: boolean;
  /** Being dragged. */
  lifted: boolean;
  /** Over before now. */
  gone: boolean;
  onKeyDown: (event: KeyboardEvent, index: number) => void;
  onOpen: (index: number) => void;
}

/** One of the member's own slots: a button that opens its editor, with grips on its edges. */
function SlotBox({ slot, index, selected, lifted, gone, onKeyDown, onOpen }: SlotBoxProps) {
  const { Icon } = MODES[slot.mode];
  return (
    <button
      type="button"
      data-slot={index}
      className={cx(
        styles.slot,
        styles[slot.mode],
        selected && styles.selected,
        lifted && styles.lifted,
        gone && styles.goneSlot,
      )}
      style={placed(slot.start, slot.end - slot.start)}
      aria-label={slotName(slot)}
      aria-haspopup="dialog"
      aria-expanded={selected}
      onKeyDown={(event) => {
        onKeyDown(event, index);
      }}
      onClick={(event) => {
        // A pointer opens it on release (see the week); this is Enter or Space.
        if (event.detail === 0) onOpen(index);
      }}
    >
      <span data-part="start" className={cx(styles.grip, styles.gripStart)} />
      <span className={styles.label}>
        <Icon className={styles.icon} />
        <span className={styles.span}>{shortSpanOf(slot)}</span>
      </span>
      <span data-part="end" className={cx(styles.grip, styles.gripEnd)} />
    </button>
  );
}

/** Up to when a day's meeting hours are over: all of a day gone by, today up to now. */
function goneOf(day: number, today: Today): number {
  if (day < today.day) return MEETING_HOURS.end;
  if (day > today.day) return MEETING_HOURS.start;
  return Math.min(Math.max(today.minute, MEETING_HOURS.start), MEETING_HOURS.end);
}

/** Now, on today's column, while it is in the meeting hours. */
function showsNow(day: number, today: Today): boolean {
  return (
    day === today.day && today.minute > MEETING_HOURS.start && today.minute < MEETING_HOURS.end
  );
}

interface DayColumnProps {
  day: number;
  today: Today;
  /** Who else can, day by day. */
  overlaps: ReadonlyMap<number, readonly Overlap[]>;
  othersCount: number;
  /** All the member's slots (as being dragged), each kept at its index. */
  slots: readonly AvailabilitySlot[];
  selected: number | null;
  lifted: number | null;
  /** A slot being drawn. */
  ghost: AvailabilitySlot | null;
  onSlotKey: (event: KeyboardEvent, index: number) => void;
  onOpen: (index: number) => void;
}

/** A day's meeting hours: what is over, who else can, now, and the member's slots. */
export function DayColumn(props: DayColumnProps) {
  const { day, today, overlaps, othersCount, slots, selected, lifted, ghost } = props;
  const gone = goneOf(day, today);
  const opens = MEETING_HOURS.start;
  return (
    <div data-day={day} className={styles.column}>
      {gone > opens && <div className={styles.past} style={placed(opens, gone - opens)} />}
      {(overlaps.get(day) ?? []).map((overlap) => (
        <Shade key={overlap.start} overlap={overlap} othersCount={othersCount} />
      ))}
      {showsNow(day, today) && <div className={styles.now} style={placed(today.minute, 0)} />}
      {slots.map(
        (slot, index) =>
          slot.day === day && (
            <SlotBox
              key={index}
              slot={slot}
              index={index}
              selected={selected === index}
              lifted={lifted === index}
              gone={slot.end <= gone}
              onKeyDown={props.onSlotKey}
              onOpen={props.onOpen}
            />
          ),
      )}
      {ghost?.day === day && (
        <div className={styles.ghost} style={placed(ghost.start, ghost.end - ghost.start)}>
          {shortSpanOf(ghost)}
        </div>
      )}
    </div>
  );
}

interface HoverCardProps {
  /** The stretch under the mouse; nothing shows without one. */
  overlap: Overlap | null;
  days: readonly number[];
  nameOf: (uid: MemberId) => string;
}

/** On a mouse: who can at the time under the pointer, and how, beside its day. */
export function HoverCard({ overlap, days, nameOf }: HoverCardProps) {
  if (!overlap) return null;
  const { people } = overlap;
  const { className, style } = besideDay(days, overlap);
  return (
    <div className={cx(styles.card, className)} style={style} aria-hidden="true">
      <p className={styles.cardHead}>
        {shortSpanOf(overlap)} · {people.length === 1 ? '1 pode' : `${String(people.length)} podem`}
      </p>
      <ul className={styles.cardPeople}>
        {people.map(({ uid, mode }) => {
          const { Icon } = MODES[mode];
          return (
            <li key={uid}>
              <Icon width={14} height={14} />
              {nameOf(uid)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
