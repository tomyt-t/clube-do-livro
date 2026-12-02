import { useId } from 'react';

import { useBackend } from '@/app/services';
import type { AfterReading } from '@/domain/cycle';
import { useCycles, useMemberCount } from '@/features/club/use-club';
import { finishCurrentReading } from '@/services/election';
import { FINISHED, peopleOutOf } from '@/ui/format';

import { ActionLine, type LineView } from './ActionLine';
import { ReadingCalendar } from './ReadingCalendar';
import styles from './AdminPage.module.css';
import { readingOf, titleOf } from './round';

interface Follows {
  /** What happens once everyone finished the book. */
  whenDone: string;
  /** What happens right after the organizer ends it. */
  rightAway: string;
}

function whatFollows(after: AfterReading): Follows {
  switch (after.kind) {
    case 'opens-round':
      return {
        whenDone: 'A próxima rodada abre quando todos terminarem ou no sábado antes da reunião.',
        rightAway: `As indicações da rodada ${String(after.number)} abrem em seguida.`,
      };
    case 'starts-reading': {
      const next = `A próxima leitura, ${titleOf(after.cycle)},`;
      return {
        whenDone: `${next} começa quando todos terminarem.`,
        rightAway: `${next} começa em seguida.`,
      };
    }
    case 'round-goes-on': {
      const round = `a rodada ${String(after.cycle.number)} segue em andamento`;
      return {
        whenDone: `A leitura se encerra quando o livro da rodada ${String(after.cycle.number)} sair.`,
        rightAway: `A leitura se encerra e ${round}.`,
      };
    }
  }
}

/**
 * The book being read, and the organizer's way to end it without waiting for
 * everyone. It shows whatever the round is doing: nominations may open
 * before the book ends.
 */
export function ReadingPanel() {
  const backend = useBackend();
  const cycles = useCycles();
  const members = useMemberCount();
  const headingId = useId();
  const reading = cycles.status === 'ready' ? readingOf(cycles.value) : null;
  if (cycles.status !== 'ready' || !reading) return null;

  const finished = peopleOutOf(reading.cycle.finishedReaders, members, FINISHED);
  const { whenDone, rightAway } = whatFollows(reading.after);
  const view: LineView = {
    headline: `Lendo: ${titleOf(reading.cycle)}`,
    detail: `${finished} ${whenDone}`,
    action: {
      label: 'Encerrar a leitura agora',
      confirm: {
        title: 'Encerrar a leitura sem esperar todos?',
        body: `${finished} ${rightAway}`,
      },
      run: () => finishCurrentReading(backend.flow, cycles.value),
    },
  };

  return (
    <section className={styles.panel} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.label}>
        Leitura
      </h2>
      <ActionLine view={view} />
      <ReadingCalendar cycle={reading.cycle} />
    </section>
  );
}
