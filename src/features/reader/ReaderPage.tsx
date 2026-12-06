import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';

import { PATHS } from '@/app/paths';
import { useBackend } from '@/app/services';
import { splitTitle } from '@/domain/book';
import { isPdfLanguage, PDF_LANGUAGES, readablePdf, type PdfLanguage } from '@/domain/pdf';
import type { AttachedPdf, Cycle } from '@/domain/types';
import { useCycles } from '@/features/club/use-club';
import { LinkButton } from '@/ui/Button';
import { describeError } from '@/ui/describe-error';
import { Notice } from '@/ui/Notice';

import { useScreenGivenBack } from './fullscreen';
import { bookKey } from './languages';
import { dropOtherCopies, loadPdf } from './pdf-cache';
import { closePdf, openPdf, type PdfDocument } from './pdfjs';
import { Reader } from './Reader';
import styles from './Reader.module.css';

type Opening =
  | { status: 'loading'; progress: number }
  | { status: 'ready'; document: PdfDocument }
  | { status: 'error'; message: string };

const CANNOT_OPEN = 'Não deu para abrir este PDF. Tente de novo em instantes.';

/** Fetches the book's PDF in a language (this device's copy, if any) and opens it. */
function useOpenedPdf(cycle: Cycle, pdf: AttachedPdf, language: PdfLanguage): Opening {
  const { club } = useBackend();
  const [opening, setOpening] = useState<Opening>({ status: 'loading', progress: 0 });
  const cycleId = cycle.id;

  useEffect(() => {
    let live = true;
    let opened: PdfDocument | null = null;
    const onProgress = (progress: number) => {
      if (live) setOpening({ status: 'loading', progress });
    };

    loadPdf({ club, cycleId, pdf, language, onProgress })
      .then(openPdf)
      .then((document) => {
        opened = document;
        if (live) setOpening({ status: 'ready', document });
        else void closePdf(document);
      })
      .catch((error: unknown) => {
        const message = describeError(error);
        const known = message !== describeError(null);
        if (live) setOpening({ status: 'error', message: known ? message : CANNOT_OPEN });
      });

    return () => {
      live = false;
      if (opened) void closePdf(opened);
    };
    // A replaced file comes with a new id: the page is keyed by it and opens afresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [club, cycleId, pdf.id, language]);

  return opening;
}

interface OpenBookProps {
  cycle: Cycle;
  pdf: AttachedPdf;
  language: PdfLanguage;
}

function OpenBook({ cycle, pdf, language }: OpenBookProps) {
  const navigate = useNavigate();
  const opening = useOpenedPdf(cycle, pdf, language);
  const { title } = splitTitle(cycle.winner?.book.title ?? pdf.name);

  if (opening.status === 'ready') {
    return (
      <Reader
        document={opening.document}
        bookKey={bookKey(cycle.id, language)}
        title={title}
        onClose={() => {
          void navigate(PATHS.reading);
        }}
      />
    );
  }

  return (
    <main className={styles.splash}>
      <p className={styles.splashLabel}>
        {opening.status === 'loading' ? 'Abrindo o livro' : 'Leitura'}
      </p>
      <h1 className={styles.splashTitle}>{title}</h1>
      {opening.status === 'loading' ? (
        <div
          className={styles.meter}
          role="progressbar"
          aria-label="Abrindo o livro"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(opening.progress * 100)}
        >
          <span style={{ transform: `scaleX(${String(opening.progress)})` }} />
        </div>
      ) : (
        <div className={styles.splashError}>
          <Notice tone="error">{opening.message}</Notice>
          <LinkButton to={PATHS.reading} variant="secondary" compact>
            Voltar
          </LinkButton>
        </div>
      )}
    </main>
  );
}

/**
 * The book of a reading, to read on the site: `/ler/<rodada>` in Portuguese,
 * `/ler/<rodada>/en` in English.
 */
export function ReaderPage() {
  const { cycleId, language: asked } = useParams();
  const cycles = useCycles();
  useScreenGivenBack();

  const all = cycles.status === 'ready' ? cycles.value : null;
  useEffect(() => {
    if (!all) return;
    // Books no longer offered leave this device too.
    const offered = all.flatMap((cycle) =>
      PDF_LANGUAGES.flatMap((language) => {
        const pdf = readablePdf(all, cycle, language);
        return pdf ? [{ cycleId: cycle.id, pdf, language }] : [];
      }),
    );
    void dropOtherCopies(offered);
  }, [all]);

  if (cycles.status === 'loading') {
    return (
      <main className={styles.splash} aria-busy="true">
        <p className={styles.splashLabel}>Abrindo o livro</p>
      </main>
    );
  }
  if (cycles.status === 'error') return <Navigate to={PATHS.reading} replace />;

  const language = asked ?? 'pt';
  const cycle = cycles.value.find((candidate) => candidate.id === cycleId);
  const pdf = cycle && isPdfLanguage(language) ? readablePdf(cycles.value, cycle, language) : null;
  if (!cycle || !pdf || !isPdfLanguage(language)) return <Navigate to={PATHS.reading} replace />;
  return <OpenBook key={`${language}:${pdf.id}`} cycle={cycle} pdf={pdf} language={language} />;
}
