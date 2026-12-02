import { useId, useState } from 'react';

import { useBackend } from '@/app/services';
import { isPageCount, MAX_PAGES, planOf } from '@/domain/schedule';
import type { Cycle } from '@/domain/types';
import { Button } from '@/ui/Button';
import { formatNoon, formatWeekday } from '@/ui/format';

import styles from './AdminPage.module.css';
import { useAction } from './use-admin';

/** The book's calendar as the organizer sees it: what the page count sets, and when. */
function calendarLine(cycle: Cycle): string {
  const plan = planOf(cycle);
  if (!plan) return 'Sem o número de páginas, o calendário não sai: informe abaixo.';
  return (
    `${String(plan.pages)} páginas, 12 por dia, contando de ${formatNoon(plan.start)}. ` +
    `Reunião ${formatWeekday(plan.meeting)}; as indicações abrem ${formatNoon(plan.nominationsOpen)}.`
  );
}

/**
 * The page count of the book being read, which the organizer may set or
 * correct at any time: it moves the meeting and the next round.
 */
export function ReadingCalendar({ cycle }: { cycle: Cycle }) {
  const { club } = useBackend();
  const action = useAction();
  const inputId = useId();
  const [value, setValue] = useState('');
  const pages = Number(value);

  return (
    <form
      className={styles.calendar}
      onSubmit={(event) => {
        event.preventDefault();
        if (!isPageCount(pages)) return;
        void action
          .run(() => club.setReadingPages({ cycleId: cycle.id, pages }))
          .then((done) => {
            if (done) setValue('');
          });
      }}
    >
      <p className={styles.detail}>{calendarLine(cycle)}</p>
      <div className={styles.calendarRow}>
        <label htmlFor={inputId} className={styles.detail}>
          Páginas
        </label>
        <input
          id={inputId}
          className={styles.pagesInput}
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_PAGES}
          placeholder={String(cycle.winner?.book.pages ?? '--')}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
        <Button
          type="submit"
          variant="secondary"
          compact
          busy={action.busy}
          disabled={!isPageCount(pages)}
        >
          Salvar
        </Button>
      </div>
      {action.error && <p className={styles.detail}>{action.error}</p>}
    </form>
  );
}
