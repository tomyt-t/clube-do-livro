import { useId, useState, type KeyboardEvent } from 'react';

import { DAY_MINUTES, formatClock, parseClock } from '@/domain/availability';
import { cx } from '@/ui/cx';

import styles from './SlotEditor.module.css';

/** Returns why the time cannot be used, or null once it is in. */
type Commit = (minute: number) => string | null;

/** Midnight closing a day reads "00:00" in the field, and is 24:00. */
function shownOf(minute: number, endOfDay: boolean): string {
  return endOfDay && minute === DAY_MINUTES ? '00:00' : formatClock(minute);
}

function minuteOf(typed: number, endOfDay: boolean): number {
  return endOfDay && typed === 0 ? DAY_MINUTES : typed;
}

/** The text being typed and what is wrong with it; it follows `shown` when that changes. */
function useTypedTime(shown: string) {
  const [text, setText] = useState(shown);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState(shown);
  if (last !== shown) {
    setLast(shown);
    setText(shown);
    setError(null);
  }
  return { text, setText, error, setError };
}

interface TimeFieldProps {
  label: string;
  value: number;
  onCommit: Commit;
  /** For an end: "00:00" means the midnight that closes the day. */
  endOfDay?: boolean;
}

/** A time typed freely ("19:30", "19h30", "1930"), taken on Enter or on leaving the field. */
export function TimeField({ label, value, onCommit, endOfDay = false }: TimeFieldProps) {
  const id = useId();
  const errorId = useId();
  const shown = shownOf(value, endOfDay);
  const { text, setText, error, setError } = useTypedTime(shown);

  const commit = () => {
    if (text === shown) return;
    const typed = parseClock(text);
    setError(
      typed === null ? 'Use horas e minutos, como 19:30.' : onCommit(minuteOf(typed, endOfDay)),
    );
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    commit();
  };

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <input
        id={id}
        className={cx(styles.time, error && styles.invalid)}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        value={text}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => {
          setText(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
      {error && (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
