import { useId, useState } from 'react';

import { useBackend } from '@/app/services';
import { isReadingNominator } from '@/domain/review';
import { isPageCount, PAGES_PER_DAY, planOf, progressOf } from '@/domain/schedule';
import type { Cycle } from '@/domain/types';
import { useMember } from '@/features/auth/session';
import { useOwnAnswer } from '@/features/club/use-club';
import { Button } from '@/ui/Button';
import { describeError } from '@/ui/describe-error';
import { formatNoon, until } from '@/ui/format';
import { Notice } from '@/ui/Notice';
import { useNow } from '@/ui/use-now';

import styles from './ReadingPlan.module.css';

/** Where the club should be in the book today, at 12 pages a day, and when it meets. */
function Pace({ cycle }: { cycle: Cycle }) {
  const now = useNow();
  const plan = planOf(cycle);
  if (!plan) {
    return (
      <p className={styles.pace}>
        Páginas: --. O calendário da leitura sai quando o número de páginas for informado.
      </p>
    );
  }
  const { day, days, page } = progressOf(plan, now);
  const today =
    day === 0
      ? `A contagem começa ${formatNoon(plan.start)}.`
      : `Hoje é o dia ${String(day)} de ${String(days)}: o clube deve estar na página ${String(page)}.`;
  return (
    <div className={styles.pace}>
      <p>
        {plan.pages} páginas, {PAGES_PER_DAY} por dia.{' '}
        {until(plan.meeting)?.replace('Até', 'Reunião')}
      </p>
      <p className={styles.today}>{today}</p>
    </div>
  );
}

/** Whoever may give the page count now: the book's nominator while it is missing, or the organizer. */
function useMayGivePages(cycle: Cycle): boolean {
  const { user, isAdmin } = useMember();
  const answer = useOwnAnswer(cycle.id, user.uid);
  const missing = (cycle.winner?.book.pages ?? null) === null;
  const nominator = answer.status === 'ready' && isReadingNominator(answer.value, cycle);
  return missing && (isAdmin || nominator);
}

/** A missing page count, asked of the book's nominator (and the organizer): the calendar needs it. */
function PagesPrompt({ cycle }: { cycle: Cycle }) {
  const { club } = useBackend();
  const inputId = useId();
  const [value, setValue] = useState('');
  const [state, setState] = useState<{ busy: boolean; error: string | null }>({
    busy: false,
    error: null,
  });
  const pages = Number(value);

  const save = async () => {
    setState({ busy: true, error: null });
    try {
      await club.setReadingPages({ cycleId: cycle.id, pages });
      setState({ busy: false, error: null });
    } catch (error) {
      setState({ busy: false, error: describeError(error) });
    }
  };

  return (
    <form
      className={styles.prompt}
      onSubmit={(event) => {
        event.preventDefault();
        if (isPageCount(pages)) void save();
      }}
    >
      <label htmlFor={inputId} className={styles.label}>
        Quantas páginas tem o livro?
      </label>
      <p className={styles.hint}>Com o número, o site calcula o ritmo e a data da reunião.</p>
      <div className={styles.row}>
        <input
          id={inputId}
          className={styles.input}
          type="number"
          inputMode="numeric"
          min={1}
          max={10000}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
        <Button type="submit" compact busy={state.busy} disabled={!isPageCount(pages)}>
          Salvar
        </Button>
      </div>
      {state.error && <Notice tone="error">{state.error}</Notice>}
    </form>
  );
}

/** The book's calendar on the reading page, and the page count when it is still missing. */
export function ReadingPlan({ cycle }: { cycle: Cycle }) {
  const asks = useMayGivePages(cycle);
  return (
    <>
      <Pace cycle={cycle} />
      {asks && <PagesPrompt cycle={cycle} />}
    </>
  );
}
