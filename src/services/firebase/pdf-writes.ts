import {
  Bytes,
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';

import {
  joinPdf,
  MAX_PDF_CHUNKS,
  PDF_LANGUAGES,
  pdfSlot,
  splitPdf,
  type PdfLanguage,
} from '@/domain/pdf';
import type { AttachedPdf, CycleId } from '@/domain/types';

import { BackendError, type OnProgress, type PdfUpload } from '../backend';

import { toAttachedPdf } from './converters';
import { refs } from './refs';

/** Said when the pieces are not the file asked for: replaced meanwhile, or already cleared. */
const GONE = [
  'unavailable',
  'O PDF desta leitura mudou ou não está mais disponível. Volte e tente de novo.',
] as const;

/**
 * The reading's PDF. The free plan has no file storage, so the file lives
 * in Firestore, in pieces under 1 MiB (`cycles/{id}/pdf/{0, 1, 2...}`), and
 * its record on the cycle (`winner.pdf`) says how to put them together.
 * Each piece is its own request: a batch takes no more than 10 MiB.
 * A second PDF, in English, works the same way beside it
 * (`cycles/{id}/pdfEn/...` and `winner.pdfEn`).
 */

/** How many pieces travel at once: enough to be quick, few enough for a phone's upload. */
const AT_ONCE = 3;

/** Runs the tasks a few at a time, telling how many are done. */
async function inTurns(tasks: readonly (() => Promise<void>)[], onProgress?: OnProgress) {
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const task = tasks[next];
      next += 1;
      await task?.();
      done += 1;
      onProgress?.(done / tasks.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, tasks.length) }, worker));
}

/** A new id like Firestore's own: 20 letters and digits. */
function newFileId(db: Firestore): string {
  return doc(collection(db, 'ids')).id;
}

interface AttachInput {
  cycleId: CycleId;
  file: PdfUpload;
  language?: PdfLanguage;
  onProgress?: OnProgress;
}

/**
 * Stores the pieces, then points the reading at them. When it replaces a
 * PDF, the record is cleared first, so nobody opens a file half replaced;
 * pieces the new file does not reach are deleted.
 */
export async function attachReadingPdf(
  db: Firestore,
  { cycleId, file, language = 'pt', onProgress }: AttachInput,
) {
  const slot = pdfSlot(language);
  const field = `winner.${slot.pdf}`;
  const cycle = refs.cycle(db, cycleId);
  const stored = await getDoc(cycle);
  const before = toAttachedPdf(stored.get(field));
  const first = stored.get(`winner.${slot.attachedAt}`) === undefined;
  const id = newFileId(db);
  const pieces = splitPdf(file.bytes);

  if (before) await updateDoc(cycle, { [field]: null });
  await inTurns(
    pieces.map((piece, index) => async () => {
      await setDoc(refs.pdfChunk(db, cycleId, index, language), {
        file: id,
        data: Bytes.fromUint8Array(piece),
      });
    }),
    onProgress,
  );
  await dropPieces(db, { cycleId, language, from: pieces.length, until: before?.chunks ?? 0 });
  await updateDoc(cycle, {
    [field]: {
      id,
      name: file.name,
      size: file.bytes.length,
      chunks: pieces.length,
      pages: file.pages,
    },
    ...(first ? { [`winner.${slot.attachedAt}`]: serverTimestamp() } : {}),
  });
}

interface DropRange {
  cycleId: CycleId;
  language: PdfLanguage;
  from: number;
  until: number;
}

async function dropPieces(db: Firestore, { cycleId, language, from, until }: DropRange) {
  const indexes = Array.from({ length: Math.max(until - from, 0) }, (_, offset) => from + offset);
  await Promise.all(indexes.map((index) => deleteDoc(refs.pdfChunk(db, cycleId, index, language))));
}

/** The record goes first, so the reading stops offering the file; then its pieces. */
export async function removeReadingPdf(
  db: Firestore,
  cycleId: CycleId,
  language: PdfLanguage = 'pt',
) {
  await updateDoc(refs.cycle(db, cycleId), { [`winner.${pdfSlot(language).pdf}`]: null });
  await dropPieces(db, { cycleId, language, from: 0, until: MAX_PDF_CHUNKS });
}

/**
 * Clears the PDFs whose time is over. Pieces first: if this stops halfway,
 * the records are still there and another device finishes the job. Only
 * languages the reading has are cleared (falling back to Portuguese when
 * already cleared, so a concurrent call stays harmless).
 */
export async function dropReadingPdf(db: Firestore, cycleId: CycleId) {
  const cycle = refs.cycle(db, cycleId);
  const stored = await getDoc(cycle);
  const active = PDF_LANGUAGES.filter((language) => {
    const record: unknown = stored.get(`winner.${pdfSlot(language).pdf}`);
    return record !== undefined && record !== null;
  });
  const languages: readonly PdfLanguage[] = active.length > 0 ? active : ['pt'];
  await Promise.all(
    languages.map((language) =>
      dropPieces(db, { cycleId, language, from: 0, until: MAX_PDF_CHUNKS }),
    ),
  );
  await updateDoc(
    cycle,
    Object.fromEntries(languages.map((language) => [`winner.${pdfSlot(language).pdf}`, null])),
  );
}

interface ReadInput {
  cycleId: CycleId;
  pdf: AttachedPdf;
  language?: PdfLanguage;
  onProgress?: OnProgress;
}

/** Every piece must belong to the file asked for: a PDF being replaced reads as an error. */
export async function readReadingPdf(
  db: Firestore,
  { cycleId, pdf, language = 'pt', onProgress }: ReadInput,
) {
  const pieces = new Array<Uint8Array>(pdf.chunks);
  await inTurns(
    Array.from({ length: pdf.chunks }, (_, index) => async () => {
      const piece = await getDoc(refs.pdfChunk(db, cycleId, index, language));
      const data: unknown = piece.get('data');
      if (piece.get('file') !== pdf.id || !(data instanceof Bytes)) throw new BackendError(...GONE);
      pieces[index] = data.toUint8Array();
    }),
    onProgress,
  );
  const bytes = joinPdf(pieces);
  if (bytes.length !== pdf.size) throw new BackendError(...GONE);
  return bytes;
}
