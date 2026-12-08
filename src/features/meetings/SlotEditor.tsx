import { useEffect, useId, useRef, type CSSProperties, type RefObject } from 'react';

import {
  DAY_MINUTES,
  formatClock,
  type Alongside,
  type AvailabilitySlot,
} from '@/domain/availability';
import type { MemberId } from '@/domain/types';
import { Button } from '@/ui/Button';
import { cx } from '@/ui/cx';
import { CrossIcon } from '@/ui/icons';

import { movedSlot, startingAt, type EarliestOn } from './calendar-edit';
import { dayHead, dayName, MODES, shortSpanOf } from './labels';
import { ModeSwitch } from './ModeSwitch';
import styles from './SlotEditor.module.css';
import { TimeField } from './TimeField';

type Change = (slot: AvailabilitySlot) => void;

interface DayFieldProps {
  slot: AvailabilitySlot;
  days: readonly number[];
  earliestOn: EarliestOn;
  onChange: Change;
}

/** Which of the meeting's days; days gone by cannot be chosen. */
function DayField({ slot, days, earliestOn, onChange }: DayFieldProps) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.fieldLabel}>
        Dia
      </label>
      <select
        id={id}
        className={styles.select}
        value={slot.day}
        onChange={(event) => {
          const day = Number(event.target.value);
          onChange(movedSlot(slot, { day, minute: slot.start }, earliestOn));
        }}
      >
        {days.map((day) => {
          const { weekday, number } = dayHead(day);
          return (
            <option key={day} value={day} disabled={earliestOn(day) >= DAY_MINUTES}>
              {weekday} {number}
            </option>
          );
        })}
      </select>
    </div>
  );
}

function startProblem(start: number, earliest: number): string | null {
  if (start >= DAY_MINUTES) return 'Comece antes da meia-noite.';
  return start < earliest ? 'Esse horário já passou.' : null;
}

/** From and to, typed. */
function SlotTimes({
  slot,
  earliest,
  onChange,
}: {
  slot: AvailabilitySlot;
  earliest: number;
  onChange: Change;
}) {
  const setStart = (start: number) => {
    const problem = startProblem(start, earliest);
    if (!problem) onChange(startingAt(slot, start));
    return problem;
  };
  const setEnd = (end: number) => {
    if (end <= slot.start) return `Termine depois das ${formatClock(slot.start)}.`;
    onChange({ ...slot, end });
    return null;
  };
  return (
    <div className={styles.times}>
      <TimeField label="Das" value={slot.start} onCommit={setStart} />
      <TimeField label="Até" value={slot.end} onCommit={setEnd} endOfDay />
    </div>
  );
}

interface CompanyProps {
  slot: AvailabilitySlot;
  company: readonly Alongside[];
  nameOf: (uid: MemberId) => string;
}

/** Who else can then, and for which part when not all of it. */
function Company({ slot, company, nameOf }: CompanyProps) {
  return (
    <div className={styles.company}>
      <p className={styles.fieldLabel}>Nesse horário</p>
      {company.length === 0 ? (
        <p className={styles.nobody}>Ninguém mais marcou ainda.</p>
      ) : (
        <ul className={styles.people}>
          {company.map(({ uid, slot: shared }) => {
            const { Icon, label } = MODES[shared.mode];
            const part = shared.start !== slot.start || shared.end !== slot.end;
            return (
              <li key={`${uid}-${String(shared.start)}`}>
                <Icon width={15} height={15} />
                <span className={styles.person}>
                  {nameOf(uid)}
                  <span className="visually-hidden"> ({label})</span>
                </span>
                {part && <span className={styles.part}>{shortSpanOf(shared)}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * Opened, the editor comes into view and takes the focus, so typing works
 * at once; Esc closes it, as `useDismiss` does for menus.
 */
function useOpenedHere(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: 'nearest' });
  }, [ref]);

  useEffect(() => {
    const element = ref.current;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    element?.addEventListener('keydown', onKeyDown);
    return () => {
      element?.removeEventListener('keydown', onKeyDown);
    };
  }, [ref, onClose]);
}

interface SlotEditorProps {
  slot: AvailabilitySlot;
  days: readonly number[];
  earliestOn: EarliestOn;
  company: readonly Alongside[];
  nameOf: (uid: MemberId) => string;
  onChange: Change;
  onRemove: () => void;
  onClose: () => void;
  /** A sheet at the bottom of the screen (phones), or a card beside the slot. */
  sheet: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * The slot being edited, for precise times: its day, from and to (typed),
 * in person or online, and who else can then. Esc or "Pronto" closes it.
 */
export function SlotEditor({
  slot,
  days,
  earliestOn,
  company,
  nameOf,
  onChange,
  onRemove,
  onClose,
  sheet,
  className,
  style,
}: SlotEditorProps) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);

  useOpenedHere(ref, onClose);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      className={cx(styles.editor, sheet && styles.sheet, className)}
      style={style}
    >
      <div className={styles.head}>
        <h3 id={titleId} className={styles.title}>
          {dayName(slot.day)}
        </h3>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Fechar">
          <CrossIcon width={18} height={18} />
        </button>
      </div>
      {days.length > 1 && (
        <DayField slot={slot} days={days} earliestOn={earliestOn} onChange={onChange} />
      )}
      <SlotTimes slot={slot} earliest={earliestOn(slot.day)} onChange={onChange} />
      <ModeSwitch
        legend="Como"
        mode={slot.mode}
        onChange={(mode) => {
          onChange({ ...slot, mode });
        }}
      />
      <Company slot={slot} company={company} nameOf={nameOf} />
      <div className={styles.actions}>
        <Button variant="danger" compact onClick={onRemove}>
          Remover
        </Button>
        <Button compact onClick={onClose}>
          Pronto
        </Button>
      </div>
    </div>
  );
}
