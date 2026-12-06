import type { AttachedPdf, Cycle, Winner } from './types';

/**
 * The reading's PDF, for works in the public domain. Whoever nominated the
 * reading attaches it; the club reads it on the site. The rules check the
 * same limits (`firestore.rules`).
 */

/** The club's storage keeps documents under 1 MiB, so a file is kept in pieces of this size. */
export const PDF_CHUNK_BYTES = 900_000;
export const MAX_PDF_CHUNKS = 24;
/** 21.6 MB: enough for a book set in type; scanned books run larger. */
export const MAX_PDF_BYTES = PDF_CHUNK_BYTES * MAX_PDF_CHUNKS;
export const MAX_PDF_NAME = 120;
export const MAX_PDF_PAGES = 5000;

/** After the first PDF is attached, it can be replaced or removed for a day. */
export const PDF_EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * A reading may have two PDFs: one in Portuguese and one in English. Nothing
 * checks a file's language: the nominator says which is which, and the site
 * shows it. Each has its own record, pieces and day to change.
 */
export const PDF_LANGUAGES = ['pt', 'en'] as const;
export type PdfLanguage = (typeof PDF_LANGUAGES)[number];

/** Where each language's PDF is kept on the winner (the Portuguese one came first). */
const SLOTS = {
  pt: { pdf: 'pdf', attachedAt: 'pdfAttachedAt' },
  en: { pdf: 'pdfEn', attachedAt: 'pdfEnAttachedAt' },
} as const satisfies Record<PdfLanguage, { pdf: keyof Winner; attachedAt: keyof Winner }>;

export function pdfSlot(language: PdfLanguage) {
  return SLOTS[language];
}

export function isPdfLanguage(value: unknown): value is PdfLanguage {
  return PDF_LANGUAGES.some((language) => language === value);
}

/** The PDF attached in a language, if any. */
export function attachedPdf(
  winner: Pick<Winner, 'pdf' | 'pdfEn'>,
  language: PdfLanguage = 'pt',
): AttachedPdf | null {
  return winner[SLOTS[language].pdf] ?? null;
}

/** `%PDF-`, how every PDF file begins. */
const SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d];

export type PdfProblem = 'not-pdf' | 'too-large';

/** What stops a file from being attached, if anything. */
export function pdfProblem(bytes: Uint8Array): PdfProblem | null {
  if (!SIGNATURE.every((byte, index) => bytes[index] === byte)) return 'not-pdf';
  return bytes.length > MAX_PDF_BYTES ? 'too-large' : null;
}

/** The stored name: no folders, and no longer than the rules take. */
export function pdfName(fileName: string): string {
  const name = (fileName.split(/[\\/]/).pop() ?? '').trim();
  return name.slice(0, MAX_PDF_NAME) || 'leitura.pdf';
}

export function splitPdf(bytes: Uint8Array): Uint8Array[] {
  const pieces: Uint8Array[] = [];
  for (let start = 0; start < bytes.length; start += PDF_CHUNK_BYTES) {
    pieces.push(bytes.subarray(start, start + PDF_CHUNK_BYTES));
  }
  return pieces;
}

export function joinPdf(pieces: readonly Uint8Array[]): Uint8Array {
  const bytes = new Uint8Array(pieces.reduce((total, piece) => total + piece.length, 0));
  let offset = 0;
  for (const piece of pieces) {
    bytes.set(piece, offset);
    offset += piece.length;
  }
  return bytes;
}

/** Until when a language's PDF can change: a day after the first one; null before any was attached. */
export function pdfEditDeadline(
  winner: Pick<Winner, 'pdfAttachedAt' | 'pdfEnAttachedAt'>,
  language: PdfLanguage = 'pt',
): Date | null {
  const first = winner[SLOTS[language].attachedAt];
  return first ? new Date(first.getTime() + PDF_EDIT_WINDOW_MS) : null;
}

/**
 * Whether the reading's nominator may attach, replace or remove its PDF in a
 * language: while it is read or waits its turn, and within a day of the
 * first one in that language.
 */
export function canChangePdf(
  cycle: Pick<Cycle, 'status' | 'winner'>,
  now = new Date(),
  language: PdfLanguage = 'pt',
): boolean {
  const open = cycle.status === 'reading' || cycle.status === 'upcoming';
  if (!open || cycle.winner === null) return false;
  const deadline = pdfEditDeadline(cycle.winner, language);
  return deadline === null || now.getTime() < deadline.getTime();
}

/**
 * A book's PDF stays for whoever is still catching up, until the reading
 * after it is over; then it leaves the club's storage. A round in between
 * that chose nothing does not count as a reading.
 */
export function isPdfExpired(cycles: readonly Cycle[], cycle: Pick<Cycle, 'number' | 'status'>) {
  if (cycle.status !== 'finished') return false;
  const after = (rounds: number) => cycles.find((other) => other.number === cycle.number + rounds);
  const next = after(1);
  if (next?.status !== 'finished') return false;
  if (next.winner !== null) return true;
  const second = after(2);
  return second?.status === 'finished' && second.winner !== null;
}

/** The PDF a cycle offers to read right now in a language, if any. */
export function readablePdf(
  cycles: readonly Cycle[],
  cycle: Cycle,
  language: PdfLanguage = 'pt',
): AttachedPdf | null {
  const pdf = cycle.winner ? attachedPdf(cycle.winner, language) : null;
  return pdf !== null && !isPdfExpired(cycles, cycle) ? pdf : null;
}

/** The languages a cycle offers its book in right now, Portuguese first. */
export function readableLanguages(cycles: readonly Cycle[], cycle: Cycle): PdfLanguage[] {
  return PDF_LANGUAGES.filter((language) => readablePdf(cycles, cycle, language) !== null);
}

/** Books with a PDF (in any language) past its time and still in storage, to clear. */
export function expiredPdfs(cycles: readonly Cycle[]): Cycle[] {
  return cycles.filter((cycle) => {
    const { winner } = cycle;
    if (!winner) return false;
    const stored = PDF_LANGUAGES.some((language) => attachedPdf(winner, language) !== null);
    return stored && isPdfExpired(cycles, cycle);
  });
}
