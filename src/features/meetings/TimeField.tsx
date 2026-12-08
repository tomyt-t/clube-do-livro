import { useId, useState, type KeyboardEvent } from 'react';

import { formatClock, parseClock } from '@/domain/availability';
import { cx } from '@/ui/cx';

import styles from './SlotEditor.module.css';

/** Returns why the time cannot be used, or null once it is in. */
type Commit = (minute: number) => string | null;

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
}

/** A time typed freely ("19:30", "19h30", "1930"), taken on Enter or on leaving the field. */
export function TimeField({ label, value, onCommit }: TimeFieldProps) {
  const id = useId();
  const errorId = useId();
  const shown = formatClock(value);
  const { text, setText, error, setError } = useTypedTime(shown);

  const commit = () => {
    if (text === shown) return;
    const typed = parseClock(text);
    setError(typed === null ? 'Use horas e minutos, como 19:30.' : onCommit(typed));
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
