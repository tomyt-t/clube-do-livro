import { useId } from 'react';

import { splitTitle } from '@/domain/book';
import { drawNumber } from '@/domain/draw';
import type { PdfLanguage } from '@/domain/pdf';
import type { Nomination } from '@/domain/types';
import { CHOSEN } from '@/features/club/methods';
import { useMemberCount, useNominations } from '@/features/club/use-club';
import { DrawReplay } from '@/features/draw/DrawGate';
import { ReadHereButton } from '@/features/reader/ReadHereButton';
import { BookCover } from '@/ui/BookCover';
import { peopleOutOf, VOTED } from '@/ui/format';

import styles from './CycleRecord.module.css';
import {
  chartRows,
  formatClosingTime,
  joinNames,
  readingPeriod,
  type DecidedCycle,
} from './history';
import { VoteChart } from './VoteChart';

/** Ends with one period, even after an abbreviation like "out.". */
const asSentence = (text: string) => (text.endsWith('.') ? text : `${text}.`);

/** How a draw came out, so anyone can redo the arithmetic. */
function DrawNote({ cycle, nominations }: { cycle: DecidedCycle; nominations: Nomination[] }) {
  const { drawnFrom, nominationId } = cycle.winner;
  const closedAt = cycle.votingClosedAt;
  if (drawnFrom.length < 2 || !closedAt) return null;
  const titleOf = (id: string) =>
    splitTitle(nominations.find((n) => n.id === id)?.book.title ?? 'Leitura indicada').title;
  const position = drawnFrom.indexOf(nominationId) + 1;

  return (
    <details className={styles.draw}>
      <summary>Como foi o sorteio</summary>
      <p>
        Empataram em votos e em 1ª opção, nesta ordem da cédula: {joinNames(drawnFrom.map(titleOf))}
        . O desempate foi um sorteio por número pseudoaleatório, gerado a partir do instante em que
        a votação fechou ({formatClosingTime(closedAt)}). Saiu o {drawNumber(closedAt.getTime())},
        que dividido por {drawnFrom.length} deixa resto {position - 1}, então venceu a {position}ª
        da lista.
      </p>
    </details>
  );
}

interface ReadablePdfsProps {
  cycle: DecidedCycle;
  languages: readonly PdfLanguage[];
}

function ReadablePdfs({ cycle, languages }: ReadablePdfsProps) {
  if (languages.length === 0) return null;
  return (
    <div className={styles.read}>
      {languages.map((language) => (
        <ReadHereButton
          key={language}
          cycleId={cycle.id}
          language={language}
          variant="secondary"
          compact
        />
      ))}
      {cycle.status === 'finished' && (
        <p className={styles.meta}>
          {languages.length > 1 ? 'Os PDFs ficam' : 'O PDF fica'} aqui até a leitura seguinte
          terminar.
        </p>
      )}
    </div>
  );
}

interface CycleRecordProps {
  cycle: DecidedCycle;
  anchor: string;
  /** The languages its PDF can still be read in on the site (until the reading after it is over). */
  readable?: readonly PdfLanguage[];
}

/** One round of the club: the book it chose and how the vote went. */
export function CycleRecord({ cycle, anchor, readable = [] }: CycleRecordProps) {
  const headingId = useId();
  const nominations = useNominations(cycle.id);
  const members = useMemberCount();
  const loaded = nominations.status === 'ready' ? nominations.value : [];
  const { title, author } = splitTitle(cycle.winner.book.title);
  const showChart = cycle.results !== null && cycle.options.length > 1;

  return (
    <section id={anchor} className={styles.record} aria-labelledby={headingId}>
      <header className={styles.header}>
        <BookCover book={cycle.winner.book} className={styles.cover} />
        <div>
          <p className={styles.number}>Leitura nº {cycle.number}</p>
          <h2 id={headingId} className={styles.title}>
            {title}
          </h2>
          {author && <p className={styles.author}>{author}</p>}
          <p className={styles.meta}>
            {asSentence(readingPeriod(cycle))} Escolhida {CHOSEN[cycle.winner.method]}. Páginas:{' '}
            {cycle.winner.book.pages ?? '--'}.
          </p>
        </div>
      </header>
      <ReadablePdfs cycle={cycle} languages={readable} />
      {showChart && (
        <VoteChart
          rows={chartRows(cycle, loaded)}
          caption={peopleOutOf(cycle.ballots, members, VOTED).replace(/\.$/, '')}
        />
      )}
      {cycle.winner.method === 'draw' && (
        <div className={styles.drawRow}>
          <DrawReplay cycle={cycle} />
          <DrawNote cycle={cycle} nominations={loaded} />
        </div>
      )}
    </section>
  );
}
