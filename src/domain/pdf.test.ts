import { describe, expect, it } from 'vitest';

import { makeBook, makeCycle } from '@/test/factories';

import {
  attachedPdf,
  canChangePdf,
  expiredPdfs,
  isPdfExpired,
  isPdfLanguage,
  joinPdf,
  MAX_PDF_BYTES,
  PDF_CHUNK_BYTES,
  pdfEditDeadline,
  pdfName,
  pdfProblem,
  readableLanguages,
  readablePdf,
  splitPdf,
} from './pdf';
import type { AttachedPdf, Winner } from './types';

const pdf: AttachedPdf = { id: 'arquivo', name: 'livro.pdf', size: 1000, chunks: 1, pages: 10 };
const pdfEn: AttachedPdf = { id: 'english', name: 'book.pdf', size: 1200, chunks: 1, pages: 11 };

function winnerWith(changes: Partial<Winner> = {}): Winner {
  return {
    nominationId: 'n1',
    book: makeBook(),
    method: 'votes',
    decidedAt: new Date('2026-11-01T12:00:00Z'),
    drawnFrom: [],
    ...changes,
  };
}

/** A file that starts like a PDF, of the given size. */
function fileOf(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.set([0x25, 0x50, 0x44, 0x46, 0x2d]);
  return bytes;
}

describe('pdfProblem', () => {
  it('takes a PDF within the size limit', () => {
    expect(pdfProblem(fileOf(2000))).toBeNull();
    expect(pdfProblem(fileOf(MAX_PDF_BYTES))).toBeNull();
  });

  it('refuses what is not a PDF, or is too large', () => {
    expect(pdfProblem(new Uint8Array([1, 2, 3]))).toBe('not-pdf');
    expect(pdfProblem(new Uint8Array(0))).toBe('not-pdf');
    expect(pdfProblem(fileOf(MAX_PDF_BYTES + 1))).toBe('too-large');
  });
});

describe('pdfName', () => {
  it('keeps the file name, without folders and within the limit', () => {
    expect(pdfName('Metamorfose.pdf')).toBe('Metamorfose.pdf');
    expect(pdfName('C:\\Livros\\Metamorfose.pdf')).toBe('Metamorfose.pdf');
    expect(pdfName('/home/ana/livro.pdf')).toBe('livro.pdf');
    expect(pdfName('   ')).toBe('leitura.pdf');
    expect(pdfName('a'.repeat(300))).toHaveLength(120);
  });
});

describe('splitPdf and joinPdf', () => {
  it('cuts a file in pieces the storage takes, and puts it back together', () => {
    const bytes = fileOf(PDF_CHUNK_BYTES * 2 + 5);
    bytes[PDF_CHUNK_BYTES] = 7;
    bytes[bytes.length - 1] = 9;
    const pieces = splitPdf(bytes);
    expect(pieces.map((piece) => piece.length)).toEqual([PDF_CHUNK_BYTES, PDF_CHUNK_BYTES, 5]);
    const joined = joinPdf(pieces);
    // Compared byte by byte here: the matcher is slow on arrays this long.
    expect(joined).toHaveLength(bytes.length);
    expect(joined.every((byte, index) => byte === bytes[index])).toBe(true);
  });

  it('keeps a small file whole', () => {
    expect(splitPdf(fileOf(10))).toHaveLength(1);
  });
});

describe('the day to change an attached PDF', () => {
  const attachedAt = new Date('2026-11-29T20:00:00Z');
  const reading = makeCycle({
    status: 'reading',
    winner: winnerWith({ pdf, pdfAttachedAt: attachedAt }),
  });

  it('ends a day after the first one was attached', () => {
    expect(pdfEditDeadline(winnerWith())).toBeNull();
    expect(pdfEditDeadline(reading.winner ?? winnerWith())).toEqual(
      new Date('2026-11-30T20:00:00Z'),
    );
  });

  it('lets the PDF change before any is attached, and for a day after', () => {
    const untouched = makeCycle({ status: 'reading', winner: winnerWith() });
    expect(canChangePdf(untouched, new Date('2027-01-01T00:00:00Z'))).toBe(true);
    expect(canChangePdf(reading, new Date('2026-11-30T19:59:59Z'))).toBe(true);
    expect(canChangePdf(reading, new Date('2026-11-30T20:00:00Z'))).toBe(false);
  });

  it('counts from the first PDF, even after it was removed', () => {
    const removed = makeCycle({
      status: 'reading',
      winner: winnerWith({ pdf: null, pdfAttachedAt: attachedAt }),
    });
    expect(canChangePdf(removed, new Date('2026-12-02T00:00:00Z'))).toBe(false);
  });

  it('is only for a reading in progress or waiting its turn', () => {
    const winner = winnerWith();
    expect(canChangePdf(makeCycle({ status: 'upcoming', winner }))).toBe(true);
    expect(canChangePdf(makeCycle({ status: 'finished', winner }))).toBe(false);
    expect(canChangePdf(makeCycle({ status: 'voting' }))).toBe(false);
  });

  it('gives the English PDF its own day to change, apart from the Portuguese one', () => {
    const enAttachedAt = new Date('2026-12-01T10:00:00Z');
    const both = makeCycle({
      status: 'reading',
      winner: winnerWith({
        pdf,
        pdfAttachedAt: attachedAt,
        pdfEn,
        pdfEnAttachedAt: enAttachedAt,
      }),
    });
    expect(isPdfLanguage('pt')).toBe(true);
    expect(isPdfLanguage('en')).toBe(true);
    expect(isPdfLanguage('es')).toBe(false);
    expect(attachedPdf(both.winner ?? winnerWith(), 'pt')).toEqual(pdf);
    expect(attachedPdf(both.winner ?? winnerWith(), 'en')).toEqual(pdfEn);
    expect(pdfEditDeadline(reading.winner ?? winnerWith(), 'en')).toBeNull();
    // Portuguese edit window is over, English has not been attached yet.
    expect(canChangePdf(reading, new Date('2026-12-01T10:00:00Z'), 'pt')).toBe(false);
    expect(canChangePdf(reading, new Date('2026-12-01T10:00:00Z'), 'en')).toBe(true);
    // English edit window runs for a day from its own first upload.
    expect(pdfEditDeadline(both.winner ?? winnerWith(), 'en')).toEqual(
      new Date('2026-12-02T10:00:00Z'),
    );
    expect(canChangePdf(both, new Date('2026-12-02T09:59:59Z'), 'en')).toBe(true);
    expect(canChangePdf(both, new Date('2026-12-02T10:00:00Z'), 'en')).toBe(false);
  });
});

describe('when a PDF leaves the storage', () => {
  const book = (number: number, status: 'reading' | 'finished' | 'nominating', has = true) =>
    makeCycle({ number, status, winner: has ? winnerWith({ pdf }) : null });

  it('stays while its book is read and through the reading after it', () => {
    const current = book(3, 'reading');
    expect(isPdfExpired([current], current)).toBe(false);

    const over = book(3, 'finished');
    expect(isPdfExpired([over], over)).toBe(false);
    expect(isPdfExpired([over, book(4, 'nominating', false)], over)).toBe(false);
    expect(isPdfExpired([over, book(4, 'reading')], over)).toBe(false);
    expect(readablePdf([over, book(4, 'reading')], over)).toEqual(pdf);
  });

  it('goes once the reading after it is over', () => {
    const over = book(3, 'finished');
    const cycles = [over, book(4, 'finished')];
    expect(isPdfExpired(cycles, over)).toBe(true);
    expect(readablePdf(cycles, over)).toBeNull();
    expect(expiredPdfs(cycles)).toEqual([over]);
  });

  it('does not take a round that chose nothing for a reading', () => {
    const over = book(3, 'finished');
    const empty = book(4, 'finished', false);
    expect(isPdfExpired([over, empty], over)).toBe(false);
    expect(isPdfExpired([over, empty, book(5, 'reading')], over)).toBe(false);
    expect(isPdfExpired([over, empty, book(5, 'finished')], over)).toBe(true);
  });

  it('has nothing to clear where no PDF is attached', () => {
    const plain = makeCycle({ number: 3, status: 'finished', winner: winnerWith() });
    expect(expiredPdfs([plain, book(4, 'finished')])).toEqual([]);
  });

  it('offers and clears the English PDF on the same schedule', () => {
    const englishOnly = makeCycle({
      number: 3,
      status: 'finished',
      winner: winnerWith({ pdfEn }),
    });
    const bilingual = makeCycle({
      number: 3,
      status: 'reading',
      winner: winnerWith({ pdf, pdfEn }),
    });
    expect(readableLanguages([bilingual], bilingual)).toEqual(['pt', 'en']);
    expect(readableLanguages([englishOnly, book(4, 'reading')], englishOnly)).toEqual(['en']);
    expect(readablePdf([englishOnly, book(4, 'reading')], englishOnly, 'en')).toEqual(pdfEn);
    expect(readablePdf([englishOnly, book(4, 'reading')], englishOnly, 'pt')).toBeNull();

    const expired = [englishOnly, book(4, 'finished')];
    expect(readableLanguages(expired, englishOnly)).toEqual([]);
    expect(expiredPdfs(expired)).toEqual([englishOnly]);
  });
});
