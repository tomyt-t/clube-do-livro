import { useId, useState } from 'react';

import { splitTitle } from '@/domain/book';
import { isPageCount, MAX_PAGES } from '@/domain/schedule';
import type { Book } from '@/domain/types';
import type { LookupResult, WorkSummary } from '@/services/lookup';
import { BookCover } from '@/ui/BookCover';
import { Button } from '@/ui/Button';

import { CoverPicker } from './CoverPicker';
import {
  checkPicks,
  composeBook,
  coverIn,
  hasPickErrors,
  NO_PICK_ERRORS,
  synopsisIn,
  titleOf,
  type CoverPick,
  type Draft,
  type SynopsisPick,
} from './draft';
import styles from './NominationForm.module.css';
import { SynopsisPicker } from './SynopsisPicker';
import { useBookLookup } from './use-lookups';

function BookPreview({ book }: { book: Book }) {
  const { title, author } = splitTitle(book.title);
  return (
    <div className={styles.preview}>
      <BookCover book={book} className={styles.previewCover} />
      <div>
        <p className={styles.previewTitle}>{title}</p>
        {author && <p className={styles.previewAuthor}>{author}</p>}
        <p className={styles.previewNote}>É assim que o clube vai ver sua indicação.</p>
      </div>
    </div>
  );
}

/** Which reading the search settled on, so a wrong match is easy to spot. */
function credits(work: WorkSummary) {
  const by = work.authors.length > 0 ? `, de ${work.authors.join(', ')}` : '';
  const details = work.details ? ` (${work.details})` : '';
  return { by, details };
}

/** Nothing under the title typed, but the same author's book with a close title. */
function ClosestWork({ work, typed }: { work: WorkSummary; typed: string }) {
  const { details } = credits(work);
  return (
    <p className={styles.found}>
      Não achamos “{typed}”. O mais próximo, do mesmo autor: <b>{work.title}</b>
      {details}. Se for o mesmo livro em outra tradução, use a capa e a sinopse abaixo; se não,
      envie as suas.
    </p>
  );
}

interface FoundWorkProps {
  result: LookupResult | null;
  typed: string;
  /** Without an author, other translations' titles are not looked for. */
  hasAuthor: boolean;
}

function NothingFound({ hasAuthor }: { hasAuthor: boolean }) {
  return (
    <p className={styles.found}>
      Não achamos esta leitura nos catálogos.{' '}
      {hasAuthor
        ? 'Envie uma capa e cole a sinopse, se quiser.'
        : 'Volte e escreva o autor: assim procuramos também outras traduções.'}
    </p>
  );
}

function FoundWork({ result, typed, hasAuthor }: FoundWorkProps) {
  if (result === null) return null;
  const { work, others } = result;
  if (work === null) return <NothingFound hasAuthor={hasAuthor} />;
  if (result.approximate) return <ClosestWork work={work} typed={typed} />;
  const { by, details } = credits(work);
  return (
    <p className={styles.found}>
      Encontramos: <b>{work.title}</b>
      {by}
      {details}.{' '}
      {others.length > 0
        ? `Pode ser também ${others.map((other) => other.title).join(' ou ')}: se não for este, volte e escreva o autor.`
        : 'Se não for este, volte e escreva o autor.'}
    </p>
  );
}

interface PagesFieldProps {
  /** What the member typed; empty to take what was found. */
  value: string;
  found: number | null;
  error: boolean;
  onChange: (value: string) => void;
}

/** The book's page count: found by the search when it can, and always correctable. */
function PagesField({ value, found, error, onChange }: PagesFieldProps) {
  const id = useId();
  const hint = found
    ? `A busca achou ${String(found)} páginas. Corrija se a sua edição tiver outro número.`
    : 'A busca não achou o número de páginas. Se souber, informe; se não, você informa quando o livro vencer.';
  return (
    <div className={styles.pages}>
      <label htmlFor={id} className={styles.pagesLabel}>
        Páginas
      </label>
      <input
        id={id}
        className={styles.pagesInput}
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_PAGES}
        placeholder={found ? String(found) : '--'}
        value={value}
        aria-invalid={error || undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <p className={styles.pagesHint}>{error ? 'Use um número de 1 a 10.000.' : hint}</p>
    </div>
  );
}

/** The page count to send: what the member typed, else what was found; null when neither. */
function pagesOf(typed: string, found: number | null): number | null | 'invalid' {
  if (typed.trim() === '') return found;
  const pages = Number(typed);
  return isPageCount(pages) ? pages : 'invalid';
}

/** The page count field's state: what was typed, and the count it gives. */
function usePages(result: LookupResult | null) {
  const [typed, setTyped] = useState('');
  const found = result?.pages ?? null;
  const pages = pagesOf(typed, found);
  return { typed, setTyped, found, pages, valid: pages === 'invalid' ? null : pages };
}

interface ReviewNominationProps {
  draft: Draft;
  /** What the member picked, null until they do (the best found is used). */
  coverPick: CoverPick | null;
  synopsisPick: SynopsisPick | null;
  onCoverPick: (pick: CoverPick) => void;
  onSynopsisPick: (pick: SynopsisPick) => void;
  /** Back to the title and author, to change the reading. */
  onBack: () => void;
  onSend: (book: Book) => void;
}

/**
 * The reading as the club will see it: the cover and synopsis found for
 * it, which the member confirms, switches or replaces (always naming where
 * a replacement came from).
 */
export function ReviewNomination(props: ReviewNominationProps) {
  const { draft, onBack, onSend } = props;
  const lookup = useBookLookup(titleOf(draft));
  const result = lookup.status === 'done' ? lookup.result : null;
  const [tried, setTried] = useState(false);
  const cover = coverIn(result, props.coverPick);
  const synopsis = synopsisIn(result, props.synopsisPick);
  const pages = usePages(result);
  const book = { ...composeBook(draft, cover, synopsis), pages: pages.valid };
  const errors = tried ? checkPicks(draft, cover, synopsis) : NO_PICK_ERRORS;

  return (
    <form
      className={styles.review}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        const ready = !hasPickErrors(checkPicks(draft, cover, synopsis));
        if (ready && pages.pages !== 'invalid') onSend(book);
      }}
    >
      <Button variant="quiet" className={styles.change} onClick={onBack}>
        Voltar e trocar o livro
      </Button>
      <BookPreview book={book} />
      <FoundWork
        result={result}
        typed={draft.title.trim()}
        hasAuthor={draft.author.trim() !== ''}
      />
      <CoverPicker
        covers={result?.covers ?? null}
        pick={cover}
        sourceError={errors.coverSource}
        onPick={props.onCoverPick}
      />
      <SynopsisPicker
        options={result?.synopses ?? null}
        pick={synopsis}
        error={errors.synopsisText}
        title={titleOf(draft)}
        onPick={props.onSynopsisPick}
      />
      <PagesField
        value={pages.typed}
        found={pages.found}
        error={tried && pages.pages === 'invalid'}
        onChange={pages.setTyped}
      />
      <div className={styles.actions}>
        <Button type="submit" disabled={result === null}>
          {result === null ? 'Buscando capa e sinopse…' : 'Enviar indicação'}
        </Button>
        <Button variant="quiet" onClick={onBack}>
          Voltar
        </Button>
      </div>
    </form>
  );
}
