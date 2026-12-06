import { useId } from 'react';

import { splitTitle } from '@/domain/book';
import type { AfterReading } from '@/domain/cycle';
import { attachedPdf, PDF_LANGUAGES } from '@/domain/pdf';
import { planOf } from '@/domain/schedule';
import type { Cycle, Winner } from '@/domain/types';
import { CHOSEN } from '@/features/club/methods';
import { ReadHereButton } from '@/features/reader/ReadHereButton';
import { BookCover } from '@/ui/BookCover';
import { buttonClass } from '@/ui/button-class';
import { cx } from '@/ui/cx';
import { countOf, formatDay } from '@/ui/format';
import { ExternalIcon } from '@/ui/icons';
import { withHost } from '@/ui/link-host';
import { PageSide } from '@/ui/Page';

import styles from './CurrentReading.module.css';
import { FinishedReading } from './FinishedReading';
import { materialsOf, shownSynopsis } from './materials';
import { ReadingMaterials } from './ReadingMaterials';
import { ReadingPlan } from './ReadingPlan';
import { ReadingSynopsis } from './ReadingSynopsis';

/** Long titles step down a size so they do not break mid-word on a phone. */
const LONG_TITLE = 26;

interface CurrentReadingProps {
  cycle: Cycle;
  winner: Winner;
  /** What its end leads to, told to whoever marks "Acabei de ler!". */
  after: AfterReading;
}

function ExternalButton({ href, label }: { href: string; label: string }) {
  return (
    <a
      className={buttonClass({ variant: 'secondary' })}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      <ExternalIcon width={18} height={18} />
      {label}
      <span className="visually-hidden"> (abre em outra aba)</span>
    </a>
  );
}

interface ReadingActionsProps {
  cycle: Cycle;
  winner: Winner;
  showsText: boolean;
}

/** The book itself, in each language its PDF is attached in; the synopsis link when its text is not shown; a PDF kept elsewhere. */
function ReadingActions({ cycle, winner, showsText }: ReadingActionsProps) {
  const link = showsText ? null : winner.book.synopsisUrl;
  const { pdfUrl } = materialsOf(winner);
  const attached = PDF_LANGUAGES.filter((language) => attachedPdf(winner, language) !== null);
  if (!link && !pdfUrl && attached.length === 0) return null;
  return (
    <div className={styles.actions}>
      {attached.map((language, index) => (
        <ReadHereButton
          key={language}
          cycleId={cycle.id}
          language={language}
          variant={index === 0 ? 'primary' : 'secondary'}
        />
      ))}
      {link && <ExternalButton href={link} label={withHost('Ler sinopse', link)} />}
      {pdfUrl && <ExternalButton href={pdfUrl} label={withHost('Abrir o PDF', pdfUrl)} />}
    </div>
  );
}

export function CurrentReading({ cycle, winner, after }: CurrentReadingProps) {
  const titleId = useId();
  const { title, author } = splitTitle(winner.book.title);
  const synopsis = shownSynopsis(winner);
  const meeting = planOf(cycle)?.meeting ?? null;

  return (
    <article className={styles.reading} aria-labelledby={titleId}>
      <div className={styles.hero}>
        <BookCover book={winner.book} className={styles.cover} />
        <div>
          <p className={styles.number}>Leitura nº {cycle.number}</p>
          <h2
            id={titleId}
            className={cx(styles.title, title.length > LONG_TITLE && styles.longTitle)}
          >
            {title}
          </h2>
          {author && <p className={styles.author}>{author}</p>}
        </div>
      </div>
      {cycle.status === 'reading' && <FinishedReading cycle={cycle} after={after} />}
      <ReadingPlan cycle={cycle} />

      <PageSide>
        <dl className={styles.facts}>
          <div>
            <dt>Lendo desde</dt>
            <dd>{formatDay(cycle.readingStartedAt ?? winner.decidedAt)}</dd>
          </div>
          <div>
            <dt>Escolhida</dt>
            <dd>{CHOSEN[winner.method]}</dd>
          </div>
          <div>
            <dt>Indicações</dt>
            <dd>{countOf(Math.max(cycle.options.length, 1), 'leitura', 'leituras')}</dd>
          </div>
          <div>
            <dt>Páginas</dt>
            <dd>{winner.book.pages ?? '--'}</dd>
          </div>
          <div>
            <dt>Reunião</dt>
            <dd>{meeting ? formatDay(meeting) : '--'}</dd>
          </div>
        </dl>
      </PageSide>

      {synopsis !== null && <ReadingSynopsis book={winner.book} text={synopsis} />}
      <ReadingActions cycle={cycle} winner={winner} showsText={synopsis !== null} />
      <ReadingMaterials cycle={cycle} winner={winner} />
    </article>
  );
}
