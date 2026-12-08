import { useCallback, useRef, type KeyboardEvent } from 'react';

import {
  alongside,
  firstOpenMinute,
  type AvailabilitySlot,
  type MeetingMode,
  type MemberAvailability,
} from '@/domain/availability';
import type { MemberId } from '@/domain/types';
import { useMediaQuery } from '@/ui/use-media-query';

import styles from './AvailabilityWeek.module.css';
import { SlotEditor } from './SlotEditor';
import { useWeekEdits } from './use-week-edits';
import { besideDay, weekStyle } from './week-layout';
import { WeekGrid } from './WeekGrid';

/** From this width the editor opens beside its slot; below, as a sheet at the bottom. */
const EDITOR_BESIDE = '(min-width: 48rem)';

export interface AvailabilityWeekProps {
  days: readonly number[];
  /** The day the reading's calendar puts the meeting on (the Sunday). */
  meetingDay: number;
  slots: readonly AvailabilitySlot[];
  /** Everyone else's availability, shaded behind the member's own. */
  others: readonly MemberAvailability[];
  /** How many others there are: a time's shade is the share of them who can. */
  othersCount: number;
  nameOf: (uid: MemberId) => string;
  /** How new slots are made: in person or online. */
  mode: MeetingMode;
  now: Date;
  /** The slot whose editor is open. */
  selected: number | null;
  onSelect: (index: number | null) => void;
  onChange: (slots: AvailabilitySlot[], selected: number | null) => void;
}

/**
 * The meeting's days side by side, hour by hour, as in a calendar app.
 * Drag on an empty spot to mark a time (a click marks an hour), drag a
 * slot to move it, its top or bottom edge to resize it, and click it to type
 * exact times or change how. On touch screens, hold before dragging. With
 * the keyboard, arrows move a slot, Shift with up or down resizes it.
 * Others' availability shades the background: the darker, the more can.
 */
export function AvailabilityWeek(props: AvailabilityWeekProps) {
  const { days, slots, others, selected, onSelect, now } = props;
  const wide = useMediaQuery(EDITOR_BESIDE);
  const focusRef = useRef<number | null>(null);
  const earliestOn = useCallback((day: number) => firstOpenMinute(day, now), [now]);
  const edits = useWeekEdits({ ...props, earliestOn });

  const onSlotKey = (event: KeyboardEvent, index: number) => {
    const at = edits.key(event, index);
    if (at !== null) focusRef.current = at;
  };

  const editing = selected === null ? undefined : slots[selected];
  const editor = editing && selected !== null && (
    <SlotEditor
      slot={editing}
      days={days}
      earliestOn={earliestOn}
      company={alongside(editing, others)}
      nameOf={props.nameOf}
      sheet={!wide}
      onChange={(slot) => edits.put(selected, slot, true)}
      onRemove={() => {
        edits.remove(selected);
      }}
      onClose={() => {
        focusRef.current = selected;
        onSelect(null);
      }}
      {...(wide ? besideDay(days, editing) : {})}
    />
  );

  return (
    <div className={styles.week} style={weekStyle(days)}>
      <WeekGrid
        {...props}
        earliestOn={earliestOn}
        focusRef={focusRef}
        onTap={edits.tap}
        onDrop={edits.drop}
        onSlotKey={onSlotKey}
      >
        {wide && editor}
      </WeekGrid>
      {!wide && editor}
      <p className="visually-hidden" aria-live="polite">
        {edits.announcement}
      </p>
    </div>
  );
}
