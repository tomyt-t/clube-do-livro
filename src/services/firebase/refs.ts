import { collection, doc, type Firestore } from 'firebase/firestore';

import type { PdfLanguage } from '@/domain/pdf';
import type { CycleId, MemberId, NominationId } from '@/domain/types';

/** The collection under a cycle that keeps each language's PDF pieces. */
const PDF_PIECES: Record<PdfLanguage, string> = { pt: 'pdf', en: 'pdfEn' };

/**
 * Every Firestore location the app touches. The layout mirrors the
 * `match` blocks in `firestore.rules`.
 */
export const refs = {
  allowlist: (db: Firestore) => collection(db, 'allowlist'),
  allowlistEntry: (db: Firestore, email: string) => doc(db, 'allowlist', email),

  members: (db: Firestore) => collection(db, 'members'),
  member: (db: Firestore, uid: MemberId) => doc(db, 'members', uid),

  cycles: (db: Firestore) => collection(db, 'cycles'),
  cycle: (db: Firestore, cycleId: CycleId) => doc(db, 'cycles', cycleId),

  nominations: (db: Firestore, cycleId: CycleId) =>
    collection(db, 'cycles', cycleId, 'nominations'),
  nomination: (db: Firestore, cycleId: CycleId, nominationId: NominationId) =>
    doc(db, 'cycles', cycleId, 'nominations', nominationId),

  answer: (db: Firestore, cycleId: CycleId, uid: MemberId) =>
    doc(db, 'cycles', cycleId, 'answers', uid),
  /** One per nominated title, by its `titleKey`: what blocks a second nomination of it. */
  title: (db: Firestore, cycleId: CycleId, key: string) =>
    doc(db, 'cycles', cycleId, 'titles', key),

  tally: (db: Firestore, cycleId: CycleId) => doc(db, 'cycles', cycleId, 'tally', 'counts'),
  receipt: (db: Firestore, cycleId: CycleId, uid: MemberId) =>
    doc(db, 'cycles', cycleId, 'receipts', uid),
  reader: (db: Firestore, cycleId: CycleId, uid: MemberId) =>
    doc(db, 'cycles', cycleId, 'readers', uid),
  readers: (db: Firestore, cycleId: CycleId) => collection(db, 'cycles', cycleId, 'readers'),
  /** When each member can meet to close the book, by their uid (see `domain/availability.ts`). */
  availability: (db: Firestore, cycleId: CycleId) =>
    collection(db, 'cycles', cycleId, 'availability'),
  ownAvailability: (db: Firestore, cycleId: CycleId, uid: MemberId) =>
    doc(db, 'cycles', cycleId, 'availability', uid),
  /**
   * One piece of the reading's PDF in a language, by its place in the file
   * (0, 1, 2...): `pdf/` for Portuguese (the first one), `pdfEn/` for English.
   */
  pdfChunk: (db: Firestore, cycleId: CycleId, index: number, language: PdfLanguage = 'pt') =>
    doc(db, 'cycles', cycleId, PDF_PIECES[language], String(index)),

  settings: (db: Firestore) => doc(db, 'settings', 'club'),
};
