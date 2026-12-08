import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';

import {
  clubMinuteOf,
  type AvailabilitySlot,
  type MeetingMode,
  type MemberAvailability,
  type Overlap,
} from '@/domain/availability';
import type { MemberId } from '@/domain/types';

import styles from './AvailabilityWeek.module.css';
import { dragOf, dragView, type Drag, type EarliestOn, type Hold } from './calendar-edit';
import { useWeekPointer } from './use-week-pointer';
import { firstHourOf, holdAt, overlapAt, overlapsByDay } from './week-layout';
import { DayColumn, DayHeads, HourMarks, HoverCard } from './WeekParts';

/** The week opens on the hours people marked; the refs are for its scroller and its days. */
function useOpeningHour(marked: () => AvailabilitySlot[]) {
  const scroller = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [hour] = useState(() => firstHourOf(marked()));
  useEffect(() => {
    const element = scroller.current;
    const hourHeight = (body.current?.offsetHeight ?? 0) / 24;
    // A third of an hour more, so its label shows whole under the day heads.
    if (element) element.scrollTop = Math.max(hour - 1 / 3, 0) * hourHeight;
  }, [hour]);
  return { scroller, body };
}

/** After a change from the keyboard, the focus goes back to the slot, wherever it went. */
function useFocusFollows(body: RefObject<HTMLElement | null>, focusRef: RefObject<number | null>) {
  useEffect(() => {
    if (focusRef.current === null) return;
    const selector = `[data-slot="${String(focusRef.current)}"]`;
    body.current?.querySelector<HTMLElement>(selector)?.focus();
    focusRef.current = null;
  });
}

function preventDefault(event: { preventDefault: () => void }) {
  event.preventDefault();
}

export interface WeekGridProps {
  days: readonly number[];
  /** The day the reading's calendar puts the meeting on. */
  meetingDay: number;
  slots: readonly AvailabilitySlot[];
  others: readonly MemberAvailability[];
  /** How many others there are: a time's shade is the share of them who can. */
  othersCount: number;
  nameOf: (uid: MemberId) => string;
  mode: MeetingMode;
  now: Date;
  earliestOn: EarliestOn;
  selected: number | null;
  /** The slot to focus after the next change. */
  focusRef: RefObject<number | null>;
  onSelect: (index: number | null) => void;
  onTap: (hold: Hold) => void;
  onDrop: (drag: Drag) => void;
  onSlotKey: (event: KeyboardEvent, index: number) => void;
  /** Laid over the week: the editor beside its slot. */
  children?: ReactNode;
}

/** The days side by side, hour by hour, with the slots, others' shade and the gestures on them. */
export function WeekGrid(props: WeekGridProps) {
  const { days, slots, others, selected, earliestOn, onSelect } = props;
  const { scroller, body } = useOpeningHour(() => [...slots, ...others.flatMap((o) => o.slots)]);
  const [hover, setHover] = useState<Overlap | null>(null);
  const overlaps = useMemo(() => overlapsByDay(days, others), [days, others]);
  useFocusFollows(body, props.focusRef);

  const { drag, handlers } = useWeekPointer(body, {
    holdAt: (target, at, touch) =>
      holdAt(target, at, slots, (index) => !touch || index === selected),
    dragOf: (hold, to) => dragOf(hold, to, slots, earliestOn),
    onDragStart: () => {
      setHover(null);
      onSelect(null);
    },
    onTap: props.onTap,
    onDrop: props.onDrop,
    onHover: (at) => {
      setHover(overlapAt(overlaps, at));
    },
  });
  const view = dragView(drag, slots, props.mode, earliestOn);
  const today = clubMinuteOf(props.now);

  return (
    <div ref={scroller} className={styles.scroller}>
      <DayHeads days={days} today={today.day} meetingDay={props.meetingDay} />
      <div ref={body} className={styles.body} {...handlers} onContextMenu={preventDefault}>
        <HourMarks />
        {days.map((day) => (
          <DayColumn
            key={day}
            day={day}
            today={today}
            overlaps={overlaps}
            othersCount={props.othersCount}
            slots={view.slots}
            selected={selected}
            lifted={view.lifted}
            ghost={view.ghost}
            onSlotKey={props.onSlotKey}
            onOpen={onSelect}
          />
        ))}
        <HoverCard overlap={selected === null ? hover : null} days={days} nameOf={props.nameOf} />
        {props.children}
      </div>
    </div>
  );
}
