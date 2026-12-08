import { useState } from 'react';

import type { AvailabilitySlot, MeetingMode } from '@/domain/availability';

import {
  drawnSlot,
  keyedSlot,
  sameSlot,
  withoutSlot,
  withSlot,
  type Drag,
  type EarliestOn,
  type Hold,
} from './calendar-edit';
import { slotName } from './labels';

export interface WeekEditsOptions {
  days: readonly number[];
  slots: readonly AvailabilitySlot[];
  /** The slot whose editor is open. */
  selected: number | null;
  /** How new slots are made: in person or online. */
  mode: MeetingMode;
  earliestOn: EarliestOn;
  /** The member's slots changed; `selected` is the slot whose editor stays open, if any. */
  onChange: (slots: AvailabilitySlot[], selected: number | null) => void;
  onSelect: (index: number | null) => void;
}

interface SlotKey {
  key: string;
  shiftKey: boolean;
  preventDefault: () => void;
}

/**
 * What clicks, drags, keys and the editor do to the member's slots, and
 * what a screen reader is told about it.
 */
export function useWeekEdits(options: WeekEditsOptions) {
  const { days, slots, selected, mode, earliestOn, onChange, onSelect } = options;
  const [announcement, setAnnouncement] = useState('');

  /** `slot` at `index`, or added; where it ended up, or null when nothing changed. */
  const put = (index: number | null, slot: AvailabilitySlot | null, open: boolean) => {
    if (!slot) return null;
    const current = index === null ? undefined : slots[index];
    if (current && sameSlot(current, slot)) return null;
    const next = withSlot(slots, index, slot);
    onChange(next.slots, open ? next.at : null);
    return next.at;
  };

  const remove = (index: number) => {
    onChange(withoutSlot(slots, index), null);
    setAnnouncement('Horário removido.');
  };

  /** A click opens a slot; on an empty spot it marks an hour, or closes the editor. */
  const tap = (hold: Hold) => {
    if (hold.kind === 'slot') onSelect(hold.index);
    else if (selected !== null) onSelect(null);
    else
      put(
        null,
        drawnSlot({ day: hold.day, from: hold.cell, to: hold.cell }, mode, earliestOn),
        true,
      );
  };

  const drop = (drag: Drag) => {
    if (drag.kind === 'draw') put(null, drawnSlot(drag.stroke, mode, earliestOn), false);
    else put(drag.index, drag.preview, false);
  };

  /** A key on a focused slot (see `keyedSlot`); where the slot is now, for the focus to follow. */
  const key = (event: SlotKey, index: number): number | null => {
    const slot = slots[index];
    const keyed = slot && keyedSlot(event, slot, days, earliestOn);
    if (!keyed) return null;
    event.preventDefault();
    if (keyed === 'remove') {
      remove(index);
      return null;
    }
    const at = put(index, keyed, selected !== null);
    if (at !== null) setAnnouncement(slotName(keyed));
    return at ?? index;
  };

  return { announcement, put, remove, tap, drop, key };
}
