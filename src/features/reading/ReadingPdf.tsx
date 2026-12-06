import { useRef, useState } from 'react';

import { useBackend } from '@/app/services';
import {
  attachedPdf,
  canChangePdf,
  MAX_PDF_BYTES,
  PDF_LANGUAGES,
  pdfEditDeadline,
  pdfName,
  pdfProblem,
  type PdfLanguage,
  type PdfProblem,
} from '@/domain/pdf';
import type { AttachedPdf, Cycle, Winner } from '@/domain/types';
import { useMember } from '@/features/auth/session';
import { LANGUAGE_NAMES } from '@/features/reader/languages';
import { countPages } from '@/features/reader/pdfjs';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { describeError } from '@/ui/describe-error';
import { countOf, formatMoment, formatSize } from '@/ui/format';
import { Notice } from '@/ui/Notice';

import styles from './ReadingMaterials.module.css';

const PROBLEMS: Record<PdfProblem, string> = {
  'not-pdf': 'Este arquivo não é um PDF.',
  'too-large': `O PDF passa de ${formatSize(MAX_PDF_BYTES)}. Tente uma versão mais leve.`,
};
const UNREADABLE = 'Não deu para abrir este PDF: ele pode estar danificado ou protegido por senha.';

type Sending =
  | { status: 'idle' }
  | { status: 'sending'; progress: number }
  | { status: 'failed'; message: string };

/** The chosen file's bytes. A `FileReader`, which every browser has had for long. */
function readBytes(file: File): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const { result } = reader;
      if (result instanceof ArrayBuffer) resolve(new Uint8Array(result));
      else reject(new Error('unreadable'));
    };
    reader.onerror = () => {
      reject(new Error('unreadable'));
    };
    reader.readAsArrayBuffer(file);
  });
}

/** Sends or removes one language's PDF, one thing at a time, with a sentence if it fails. */
function usePdfActions(cycle: Cycle, language: PdfLanguage) {
  const { club } = useBackend();
  const { user } = useMember();
  const [sending, setSending] = useState<Sending>({ status: 'idle' });
  const target = { cycleId: cycle.id, uid: user.uid, language };
  const fail = (message: string) => {
    setSending({ status: 'failed', message });
  };

  const attach = async (chosen: File) => {
    setSending({ status: 'sending', progress: 0 });
    try {
      const bytes = await readBytes(chosen);
      const problem = pdfProblem(bytes);
      // Opened once before it is sent: a file nobody could read never goes up.
      const pages = problem ? null : await countPages(bytes).catch(() => null);
      if (pages === null) {
        fail(problem ? PROBLEMS[problem] : UNREADABLE);
        return;
      }
      const onProgress = (progress: number) => {
        setSending({ status: 'sending', progress });
      };
      const file = { name: pdfName(chosen.name), bytes, pages };
      await club.attachReadingPdf({ ...target, file, onProgress });
      setSending({ status: 'idle' });
    } catch (error) {
      fail(describeError(error));
    }
  };

  const remove = async () => {
    setSending({ status: 'sending', progress: 0 });
    try {
      await club.removeReadingPdf(target);
      setSending({ status: 'idle' });
    } catch (error) {
      fail(describeError(error));
    }
  };

  return { sending, attach, remove };
}

/** What can still be done about a language's PDF, and until when (null before any was attached). */
function windowLine(
  pdf: AttachedPdf | null,
  open: boolean,
  deadline: Date | null,
  language: PdfLanguage,
): string | null {
  if (!open) {
    return pdf
      ? 'O prazo para trocar ou tirar terminou.'
      : `O prazo para anexar o PDF em ${LANGUAGE_NAMES[language]} terminou.`;
  }
  if (deadline === null) return null;
  const until = formatMoment(deadline);
  return pdf ? `Dá para trocar ou tirar até ${until}.` : `Dá para anexar outro até ${until}.`;
}

function describePdf(pdf: AttachedPdf, language: PdfLanguage): string {
  const pages = countOf(pdf.pages, 'página', 'páginas');
  return `PDF em ${LANGUAGE_NAMES[language]}: ${pdf.name} (${pages}, ${formatSize(pdf.size)}).`;
}

interface PdfButtonsProps {
  language: PdfLanguage;
  attached: boolean;
  busy: boolean;
  onChoose: (file: File) => void;
  onRemove: () => void;
}

/** Choosing a file (the input itself stays out of sight) and taking the PDF away. */
function PdfButtons({ language, attached, busy, onChoose, onRemove }: PdfButtonsProps) {
  const input = useRef<HTMLInputElement>(null);
  const name = LANGUAGE_NAMES[language];
  return (
    <div className={styles.actions}>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="visually-hidden"
        aria-label={`Arquivo PDF em ${name}`}
        tabIndex={-1}
        onChange={(event) => {
          const [chosen] = event.target.files ?? [];
          // Cleared, so choosing the same file again still counts as a choice.
          event.target.value = '';
          if (chosen) onChoose(chosen);
        }}
      />
      <Button variant="secondary" compact busy={busy} onClick={() => input.current?.click()}>
        {attached ? `Trocar PDF em ${name}` : `Anexar PDF em ${name}`}
      </Button>
      {attached && (
        <Button
          variant="quiet"
          compact
          disabled={busy}
          aria-label={`Tirar PDF em ${name}`}
          onClick={onRemove}
        >
          Tirar
        </Button>
      )}
    </div>
  );
}

interface PdfSlotProps {
  cycle: Cycle;
  winner: Winner;
  language: PdfLanguage;
  now: Date;
}

/** One language's PDF slot, with its own edit window, progress and removal dialog. */
function PdfSlot({ cycle, winner, language, now }: PdfSlotProps) {
  const { sending, attach, remove } = usePdfActions(cycle, language);
  const [asking, setAsking] = useState(false);
  const pdf = attachedPdf(winner, language);
  const deadline = pdfEditDeadline(winner, language);
  const open = canChangePdf(cycle, now, language);
  const busy = sending.status === 'sending';
  const name = LANGUAGE_NAMES[language];
  // Never attached, and no longer possible: nothing to say for this language.
  if (!open && deadline === null) return null;

  const line = windowLine(pdf, open, deadline, language);

  return (
    <div className={styles.pdfSlot}>
      {pdf && <p className={styles.attached}>{describePdf(pdf, language)}</p>}
      {line && <p className={styles.hint}>{line}</p>}
      {busy && (
        <p className={styles.sending} role="status">
          {pdf ? `Atualizando o PDF em ${name}` : `Enviando o PDF em ${name}`}:{' '}
          {Math.round(sending.progress * 100)}%
        </p>
      )}
      {sending.status === 'failed' && <Notice tone="error">{sending.message}</Notice>}
      {open && (
        <PdfButtons
          language={language}
          attached={pdf !== null}
          busy={busy}
          onChoose={(file) => {
            void attach(file);
          }}
          onRemove={() => {
            setAsking(true);
          }}
        />
      )}
      <ConfirmDialog
        open={asking}
        title={`Tirar o PDF em ${name}?`}
        confirmLabel="Tirar"
        tone="danger"
        onConfirm={() => {
          setAsking(false);
          void remove();
        }}
        onCancel={() => {
          setAsking(false);
        }}
      >
        <p>O clube deixa de poder ler o PDF em {name} aqui.</p>
      </ConfirmDialog>
    </div>
  );
}

interface ReadingPdfProps {
  cycle: Cycle;
  winner: Winner;
}

/**
 * For whoever nominated the reading: attach its PDFs (Portuguese and/or
 * English), for the club to read on the site. Optional, and meant for works
 * in the public domain. Each language can be replaced or removed for a day
 * from the first upload; then it stays.
 */
export function ReadingPdf({ cycle, winner }: ReadingPdfProps) {
  const now = new Date();
  const visible = PDF_LANGUAGES.some(
    (language) => canChangePdf(cycle, now, language) || pdfEditDeadline(winner, language) !== null,
  );
  if (!visible) return null;

  const showIntro = PDF_LANGUAGES.some(
    (language) => canChangePdf(cycle, now, language) && pdfEditDeadline(winner, language) === null,
  );

  return (
    <div className={styles.pdf}>
      {showIntro && (
        <p className={styles.hint}>
          Opcional, para obras em domínio público: o clube lê aqui no site, em português e em inglês
          (até {formatSize(MAX_PDF_BYTES)} cada). Depois de anexar, dá para trocar ou tirar por 24
          horas.
        </p>
      )}
      {PDF_LANGUAGES.map((language) => (
        <PdfSlot key={language} cycle={cycle} winner={winner} language={language} now={now} />
      ))}
    </div>
  );
}
