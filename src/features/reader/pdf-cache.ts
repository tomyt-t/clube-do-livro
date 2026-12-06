import type { PdfLanguage } from '@/domain/pdf';
import type { AttachedPdf, CycleId } from '@/domain/types';
import type { ClubPort, OnProgress } from '@/services/backend';

import { bookKey } from './languages';

/**
 * A copy of each book's PDF on this device, so it is fetched from the club's
 * storage once and opens at once afterwards (also without a connection).
 * Kept in the browser's cache storage; if that is not there, or the browser
 * cleared it, the file is simply fetched again.
 */

const CACHE = 'clube-pdf';

/**
 * A name for the copy: never requested from the network, only looked up.
 * `book` is the cycle, and the language for a PDF not in Portuguese (see `bookKey`).
 */
function addressOf(book: string, pdf: AttachedPdf): string {
  return `${location.origin}/clube-pdf/${encodeURIComponent(book)}/${pdf.id}`;
}

async function openCache(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(CACHE);
  } catch {
    return null;
  }
}

async function readCopy(book: string, pdf: AttachedPdf): Promise<Uint8Array | null> {
  try {
    const cache = await openCache();
    const copy = await cache?.match(addressOf(book, pdf));
    if (!copy) return null;
    const bytes = new Uint8Array(await copy.arrayBuffer());
    return bytes.length === pdf.size ? bytes : null;
  } catch {
    return null;
  }
}

/** Keeps the file for next time, and lets go of every other copy of this book in this language. */
export async function keepCopy(book: string, pdf: AttachedPdf, bytes: Uint8Array) {
  try {
    const cache = await openCache();
    if (!cache) return;
    const address = addressOf(book, pdf);
    const folder = address.slice(0, address.lastIndexOf('/') + 1);
    const copies = await cache.keys();
    await Promise.all(
      copies
        .filter(({ url }) => url.startsWith(folder) && url !== address)
        .map((copy) => cache.delete(copy)),
    );
    const headers = { 'Content-Type': 'application/pdf' };
    await cache.put(address, new Response(bytes.slice(), { headers }));
  } catch {
    // Out of space, or a private window: the reader works without the copy.
  }
}

/** Lets go of the copies of books whose PDF is no longer offered. */
export async function dropOtherCopies(
  offered: readonly { cycleId: CycleId; pdf: AttachedPdf; language: PdfLanguage }[],
) {
  try {
    const cache = await openCache();
    if (!cache) return;
    const keep = new Set(
      offered.map(({ cycleId, pdf, language }) => addressOf(bookKey(cycleId, language), pdf)),
    );
    const copies = await cache.keys();
    await Promise.all(copies.filter(({ url }) => !keep.has(url)).map((copy) => cache.delete(copy)));
  } catch {
    // Nothing depends on it.
  }
}

interface LoadInput {
  club: ClubPort;
  cycleId: CycleId;
  pdf: AttachedPdf;
  language?: PdfLanguage;
  onProgress?: OnProgress;
}

/** The book's PDF: this device's copy if it has one, the club's storage otherwise. */
export async function loadPdf({
  club,
  cycleId,
  pdf,
  language = 'pt',
  onProgress,
}: LoadInput): Promise<Uint8Array> {
  const book = bookKey(cycleId, language);
  const copy = await readCopy(book, pdf);
  if (copy) return copy;
  const bytes = await club.readReadingPdf({
    cycleId,
    pdf,
    language,
    ...(onProgress ? { onProgress } : {}),
  });
  void keepCopy(book, pdf, bytes);
  return bytes;
}
