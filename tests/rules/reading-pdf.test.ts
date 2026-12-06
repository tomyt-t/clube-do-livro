import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Bytes,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PDF_CHUNK_BYTES, PDF_EDIT_WINDOW_MS, type PdfLanguage } from '@/domain/pdf';
import type { AttachedPdf } from '@/domain/types';
import { setReadingMaterials } from '@/services/firebase/member-writes';
import {
  attachReadingPdf,
  dropReadingPdf,
  readReadingPdf,
  removeReadingPdf,
} from '@/services/firebase/pdf-writes';

import {
  admin,
  ana,
  bia,
  bookFor,
  caio,
  createEnv,
  cycleData,
  CYCLE,
  dbAs,
  N_ANA,
  N_BIA,
  PAST,
  seedReading,
  withoutRules,
  type Persona,
} from './helpers';

// The reading's PDF: stored in pieces by whoever nominated the reading, read
// by every member, changed only within a day of the first one, and cleared
// once the reading after the book is over.

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createEnv();
});

afterAll(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  // Ana's reading won; Bia passed.
  await seedReading(env);
  await withoutRules(env, async (db) => {
    await setDoc(doc(db, 'cycles', CYCLE, 'answers', ana.uid), { nominationId: N_ANA });
    await setDoc(doc(db, 'cycles', CYCLE, 'answers', bia.uid), { nominationId: null });
  });
});

const FILE_ID = 'abcdefghij0123456789';
const OTHER_ID = 'zyxwvutsrq9876543210';

/** A file that starts like a PDF, of the given size. */
function pdfBytes(size = 3000): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.set([0x25, 0x50, 0x44, 0x46, 0x2d]);
  return bytes;
}

const upload = (bytes = pdfBytes()) => ({ name: 'livro.pdf', bytes, pages: 12 });
const cycleOf = (db: Firestore) => doc(db, 'cycles', CYCLE);
const pieceOf = (
  db: Firestore,
  index: number | string,
  cycleId = CYCLE,
  language: PdfLanguage = 'pt',
) => doc(db, 'cycles', cycleId, language === 'en' ? 'pdfEn' : 'pdf', String(index));
const piece = (file = FILE_ID, size = 100) => ({
  file,
  data: Bytes.fromUint8Array(new Uint8Array(size).fill(1)),
});
const record = (changes: Partial<AttachedPdf> = {}): AttachedPdf => ({
  id: FILE_ID,
  name: 'livro.pdf',
  size: 100,
  chunks: 1,
  pages: 12,
  ...changes,
});

const attachAs = (persona: Persona, bytes?: Uint8Array, language?: PdfLanguage) =>
  attachReadingPdf(dbAs(env, persona), { cycleId: CYCLE, file: upload(bytes), language });

async function storedRecord(language: PdfLanguage = 'pt'): Promise<AttachedPdf> {
  const cycle = await getDoc(cycleOf(dbAs(env, caio)));
  return cycle.get(language === 'en' ? 'winner.pdfEn' : 'winner.pdf') as AttachedPdf;
}

/** A PDF attached `hoursAgo`: one piece and its record. */
async function seedAttached(hoursAgo: number, cycleId = CYCLE, language: PdfLanguage = 'pt') {
  const attachedAt = Timestamp.fromMillis(Date.now() - hoursAgo * 60 * 60 * 1000);
  const field = language === 'en' ? 'winner.pdfEn' : 'winner.pdf';
  const stamp = language === 'en' ? 'winner.pdfEnAttachedAt' : 'winner.pdfAttachedAt';
  await withoutRules(env, async (db) => {
    await setDoc(pieceOf(db, 0, cycleId, language), piece());
    await updateDoc(doc(db, 'cycles', cycleId), {
      [field]: record(),
      [stamp]: attachedAt,
    });
  });
}

describe('attaching the PDF', () => {
  it('is for whoever nominated the reading, and every member reads it whole', async () => {
    const bytes = pdfBytes(PDF_CHUNK_BYTES * 2 + 10);
    bytes[bytes.length - 1] = 42;
    await assertSucceeds(attachAs(ana, bytes));

    const stored = await storedRecord();
    expect(stored).toMatchObject({ name: 'livro.pdf', size: bytes.length, chunks: 3, pages: 12 });
    const read = await assertSucceeds(
      readReadingPdf(dbAs(env, caio), { cycleId: CYCLE, pdf: stored }),
    );
    expect(read).toHaveLength(bytes.length);
    expect(read.at(-1)).toBe(42);
  });

  it('is not for another member, nor for the organizer', async () => {
    await assertFails(attachAs(bia));
    await assertFails(attachAs(admin));
    await assertFails(setDoc(pieceOf(dbAs(env, bia), 0), piece()));
    await assertFails(setDoc(pieceOf(dbAs(env, admin), 0), piece()));
  });

  it('is for a nominator whose reading was merged into the chosen one', async () => {
    await withoutRules(env, async (db) => {
      await updateDoc(cycleOf(db), { merged: { [N_BIA]: N_ANA } });
      await setDoc(doc(db, 'cycles', CYCLE, 'answers', bia.uid), { nominationId: N_BIA });
    });
    await assertSucceeds(attachAs(bia));
  });

  it('takes pieces only in their place, in bytes, within the size', async () => {
    const db = dbAs(env, ana);
    await assertSucceeds(setDoc(pieceOf(db, 0), piece()));
    await assertSucceeds(setDoc(pieceOf(db, 23), piece()));
    await assertFails(setDoc(pieceOf(db, 24), piece()));
    await assertFails(setDoc(pieceOf(db, 'capa'), piece()));
    await assertFails(setDoc(pieceOf(db, 1), piece(FILE_ID, PDF_CHUNK_BYTES + 1)));
    await assertFails(setDoc(pieceOf(db, 1), { file: FILE_ID, data: 'texto' }));
    await assertFails(setDoc(pieceOf(db, 1), { ...piece(), extra: true }));
    await assertFails(setDoc(pieceOf(db, 1), piece('um id qualquer')));
  });

  it('records only a PDF whose pieces are there', async () => {
    const db = dbAs(env, ana);
    const attach = (pdf: unknown) =>
      updateDoc(cycleOf(db), { 'winner.pdf': pdf, 'winner.pdfAttachedAt': serverTimestamp() });
    // No piece stored yet.
    await assertFails(attach(record()));
    await setDoc(pieceOf(db, 0), piece());
    // Another file's id, pieces that are missing, a piece left over, limits and shape.
    await assertFails(attach(record({ id: OTHER_ID })));
    await assertFails(attach(record({ chunks: 2 })));
    await assertFails(attach(record({ chunks: 25 })));
    await assertFails(attach(record({ size: 30_000_000 })));
    await assertFails(attach(record({ pages: 0 })));
    await assertFails(attach(record({ name: '' })));
    await assertFails(attach({ ...record(), extra: true }));
    await setDoc(pieceOf(db, 1), piece());
    await assertFails(attach(record()));
    await deleteDoc(pieceOf(db, 1));
    await assertSucceeds(attach(record()));
  });

  it('stamps the first PDF with the server time, for good', async () => {
    const db = dbAs(env, ana);
    await setDoc(pieceOf(db, 0), piece());
    await assertFails(updateDoc(cycleOf(db), { 'winner.pdf': record() }));
    await assertFails(
      updateDoc(cycleOf(db), { 'winner.pdf': record(), 'winner.pdfAttachedAt': PAST }),
    );
    await assertSucceeds(
      updateDoc(cycleOf(db), {
        'winner.pdf': record(),
        'winner.pdfAttachedAt': serverTimestamp(),
      }),
    );
    // The day counts from the first one: it cannot be started again.
    await assertFails(updateDoc(cycleOf(db), { 'winner.pdfAttachedAt': serverTimestamp() }));
    await assertFails(
      updateDoc(cycleOf(db), { 'winner.pdf': null, 'winner.pdfAttachedAt': serverTimestamp() }),
    );
  });

  it('is closed once the reading is over', async () => {
    await withoutRules(env, (db) => updateDoc(cycleOf(db), { status: 'finished' }));
    await assertFails(attachAs(ana));
    await assertFails(setDoc(pieceOf(dbAs(env, ana), 0), piece()));
  });

  it('keeps the pieces from anyone outside the club', async () => {
    await seedAttached(1);
    const outsider = env.authenticatedContext('stranger-uid', {
      email: 'stranger@example.com',
      email_verified: true,
    });
    await assertFails(getDoc(pieceOf(outsider.firestore() as unknown as Firestore, 0)));
    await assertSucceeds(getDoc(pieceOf(dbAs(env, bia), 0)));
  });

  it('keeps an English PDF apart from the Portuguese one, with its own pieces and day to change', async () => {
    const db = dbAs(env, ana);
    const bytes = pdfBytes(4500);
    bytes[bytes.length - 1] = 99;
    await assertSucceeds(attachAs(ana, bytes, 'en'));

    const stored = await storedRecord('en');
    expect(stored).toMatchObject({ name: 'livro.pdf', size: 4500, chunks: 1, pages: 12 });
    const read = await assertSucceeds(
      readReadingPdf(dbAs(env, caio), { cycleId: CYCLE, pdf: stored, language: 'en' }),
    );
    expect(read.at(-1)).toBe(99);

    // Nobody else can attach or remove the English PDF.
    await assertFails(attachAs(bia, undefined, 'en'));
    await assertFails(attachAs(admin, undefined, 'en'));
    await assertFails(removeReadingPdf(dbAs(env, bia), CYCLE, 'en'));

    // Portuguese pieces cannot back the English record, nor can a null timestamp brick a slot.
    await assertFails(updateDoc(cycleOf(db), { 'winner.pdfAttachedAt': null }));
    await setDoc(pieceOf(db, 0, CYCLE, 'pt'), piece(OTHER_ID));
    await assertFails(updateDoc(cycleOf(db), { 'winner.pdfEn': record({ id: OTHER_ID }) }));
    await deleteDoc(pieceOf(db, 0, CYCLE, 'pt'));
  });
});

describe('a day to change the PDF', () => {
  it('lets its nominator replace or remove it within the day', async () => {
    await attachAs(ana);
    const first = await storedRecord();
    await assertSucceeds(attachAs(ana, pdfBytes(5000)));
    const second = await storedRecord();
    expect(second.size).toBe(5000);
    expect(second.id).not.toBe(first.id);

    await assertSucceeds(removeReadingPdf(dbAs(env, ana), CYCLE));
    const cycle = await getDoc(cycleOf(dbAs(env, caio)));
    expect(cycle.get('winner.pdf')).toBeNull();
    expect((await getDoc(pieceOf(dbAs(env, caio), 0))).exists()).toBe(false);
    await assertSucceeds(attachAs(ana));
  });

  it('is nobody else’s to replace or remove', async () => {
    await seedAttached(1);
    await assertFails(removeReadingPdf(dbAs(env, bia), CYCLE));
    await assertFails(removeReadingPdf(dbAs(env, admin), CYCLE));
    await assertFails(deleteDoc(pieceOf(dbAs(env, bia), 0)));
    await assertFails(updateDoc(pieceOf(dbAs(env, admin), 0), piece(OTHER_ID)));
  });

  it('ends a day after the first PDF: then it stays as it is', async () => {
    await seedAttached(PDF_EDIT_WINDOW_MS / (60 * 60 * 1000) + 1);
    const db = dbAs(env, ana);
    await assertFails(attachAs(ana));
    await assertFails(removeReadingPdf(db, CYCLE));
    await assertFails(setDoc(pieceOf(db, 0), piece(OTHER_ID)));
    await assertFails(setDoc(pieceOf(db, 1), piece()));
    await assertFails(deleteDoc(pieceOf(db, 0)));
    await assertFails(updateDoc(cycleOf(db), { 'winner.pdf': null }));

    // The rest of the reading's materials stays hers to change.
    const link = 'https://pt.wikipedia.org/wiki/Torto_Arado';
    await assertSucceeds(setReadingMaterials(db, CYCLE, { link, display: 'text', pdfUrl: null }));
    expect(await storedRecord()).toEqual(record());
  });

  it('counts from the first PDF even after it was removed', async () => {
    await seedAttached(30);
    await withoutRules(env, async (db) => {
      await updateDoc(cycleOf(db), { 'winner.pdf': null });
      await deleteDoc(pieceOf(db, 0));
    });
    await assertFails(attachAs(ana));
  });

  it('lets the English PDF change on its own day even after Portuguese is locked', async () => {
    await seedAttached(PDF_EDIT_WINDOW_MS / (60 * 60 * 1000) + 1, CYCLE, 'pt');
    const db = dbAs(env, ana);
    await assertFails(attachAs(ana, undefined, 'pt'));
    await assertSucceeds(attachAs(ana, pdfBytes(4000), 'en'));

    // Piggybacking a Portuguese change onto an English update is still refused.
    await assertFails(updateDoc(cycleOf(db), { 'winner.pdf': null, 'winner.pdfEn': null }));
    await assertSucceeds(removeReadingPdf(db, CYCLE, 'en'));
    expect((await getDoc(cycleOf(dbAs(env, caio)))).get('winner.pdfEn')).toBeNull();
    expect(await storedRecord('pt')).toEqual(record());

    // Once English's own day is over, it locks too.
    await seedAttached(PDF_EDIT_WINDOW_MS / (60 * 60 * 1000) + 1, CYCLE, 'en');
    await assertFails(attachAs(ana, undefined, 'en'));
    await assertFails(removeReadingPdf(db, CYCLE, 'en'));
  });
});

describe('clearing the PDF', () => {
  const NEXT = 'ciclo-2';
  const THIRD = 'ciclo-3';
  const winner = {
    nominationId: N_BIA,
    book: bookFor(N_BIA),
    method: 'unopposed',
    decidedAt: Timestamp.now(),
    drawnFrom: [],
  };

  const seedRound = (id: string, number: number, cycle: Record<string, unknown>) =>
    withoutRules(env, (db) => setDoc(doc(db, 'cycles', id), cycleData({ number, ...cycle })));

  /** The book of round 1 is over, with its PDF still stored. */
  async function seedOver() {
    await seedAttached(100);
    await withoutRules(env, (db) => updateDoc(cycleOf(db), { status: 'finished' }));
  }

  const drop = (persona: Persona = caio) => dropReadingPdf(dbAs(env, persona), CYCLE);

  it('waits for the reading after the book to be over', async () => {
    await seedOver();
    await assertFails(drop());
    await seedRound(NEXT, 2, { status: 'nominating' });
    await assertFails(drop());
    await seedRound(NEXT, 2, { status: 'reading', winner });
    await assertFails(drop());
    await assertFails(drop(admin));
    // Whoever is still catching up reads it meanwhile.
    await assertSucceeds(getDoc(pieceOf(dbAs(env, bia), 0)));
  });

  it('is up to any member once that reading is over', async () => {
    await seedOver();
    await seedRound(NEXT, 2, { status: 'finished', winner });
    await assertSucceeds(drop());

    const db = dbAs(env, bia);
    expect((await getDoc(pieceOf(db, 0))).exists()).toBe(false);
    const cycle = await getDoc(cycleOf(db));
    expect(cycle.get('winner.pdf')).toBeNull();
    expect(cycle.get('winner.nominationId')).toBe(N_ANA);
    // Again does no harm: another device may be clearing at the same time.
    await assertSucceeds(drop(bia));
  });

  it('never clears the PDF of a book still being read', async () => {
    await seedAttached(100);
    await seedRound(NEXT, 2, { status: 'finished', winner });
    await assertFails(drop());
    await assertFails(deleteDoc(pieceOf(dbAs(env, caio), 0)));
  });

  it('does not take a round that chose nothing for a reading', async () => {
    await seedOver();
    await seedRound(NEXT, 2, { status: 'finished' });
    await assertFails(drop());
    await seedRound(THIRD, 3, { status: 'reading', winner });
    await assertFails(drop());
    await seedRound(THIRD, 3, { status: 'finished', winner });
    await assertSucceeds(drop());
  });

  it('changes nothing else of a book that is over', async () => {
    await seedOver();
    await seedRound(NEXT, 2, { status: 'finished', winner });
    const cycle = cycleOf(dbAs(env, caio));
    await assertFails(updateDoc(cycle, { 'winner.pdf': record({ id: OTHER_ID }) }));
    await assertFails(updateDoc(cycle, { 'winner.pdfEn': record({ id: OTHER_ID }) }));
    await assertFails(updateDoc(cycle, { 'winner.pdf': null, 'winner.pdfUrl': null }));
    await assertFails(updateDoc(cycle, { 'winner.pdf': null, status: 'reading' }));
    await assertFails(setDoc(pieceOf(dbAs(env, caio), 0), piece(OTHER_ID)));
  });

  it('clears both Portuguese and English PDFs once expired', async () => {
    await seedOver();
    await seedAttached(100, CYCLE, 'en');
    await seedRound(NEXT, 2, { status: 'finished', winner });
    await assertSucceeds(drop());

    const db = dbAs(env, bia);
    expect((await getDoc(pieceOf(db, 0, CYCLE, 'pt'))).exists()).toBe(false);
    expect((await getDoc(pieceOf(db, 0, CYCLE, 'en'))).exists()).toBe(false);
    const cycle = await getDoc(cycleOf(db));
    expect(cycle.get('winner.pdf')).toBeNull();
    expect(cycle.get('winner.pdfEn')).toBeNull();
  });

  it('clears an English-only PDF once expired', async () => {
    await seedAttached(100, CYCLE, 'en');
    await withoutRules(env, (db) => updateDoc(cycleOf(db), { status: 'finished' }));
    await seedRound(NEXT, 2, { status: 'finished', winner });
    await assertSucceeds(drop());

    const db = dbAs(env, bia);
    expect((await getDoc(pieceOf(db, 0, CYCLE, 'en'))).exists()).toBe(false);
    expect((await getDoc(cycleOf(db))).get('winner.pdfEn')).toBeNull();
  });
});
