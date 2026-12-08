import { Timestamp } from 'firebase/firestore';

import { decodeDays, type MemberAvailability } from '@/domain/availability';
import { SYNOPSIS_SOURCES } from '@/domain/book';
import { isPageCount } from '@/domain/schedule';
import { MAX_PDF_BYTES, MAX_PDF_CHUNKS, MAX_PDF_NAME, MAX_PDF_PAGES } from '@/domain/pdf';
import {
  MAX_CONFLICT_GROUPS,
  MAX_GROUP_SIZE,
  type CycleReview,
  type Merged,
} from '@/domain/review';
import type {
  AttachedPdf,
  Book,
  ClubSettings,
  Cycle,
  CycleStatus,
  DecisionMethod,
  Nomination,
  OwnAnswer,
  SynopsisDisplay,
  Tally,
  VoteResults,
  Winner,
} from '@/domain/types';

import type { AllowlistEntry, MemberProfile } from '../backend';

/**
 * Turns raw Firestore data into domain objects. Readers never throw:
 * a malformed document becomes `null` and is skipped by the caller.
 */

type Data = Record<string, unknown>;

const CYCLE_STATUSES: readonly CycleStatus[] = [
  'nominating',
  'voting',
  'tallying',
  'upcoming',
  'reading',
  'finished',
];
const METHODS: readonly DecisionMethod[] = ['votes', 'first-choices', 'draw', 'unopposed'];
const SYNOPSIS_DISPLAYS: readonly SynopsisDisplay[] = ['text', 'link'];

function isRecord(value: unknown): value is Data {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return allowed.find((option) => option === value) ?? null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
}

function dateOrNull(value: unknown): Date | null {
  return value instanceof Timestamp ? value.toDate() : null;
}

function textList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

function toTally(value: unknown): Tally | null {
  if (!isRecord(value)) return null;
  return Object.fromEntries(Object.entries(value).map(([key, votes]) => [key, count(votes)]));
}

/** Stored as `{ ids, groups }`: `ids` (every flagged id) is null while the check runs. */
export function toReview(value: unknown): CycleReview | null {
  if (!isRecord(value)) return null;
  if (value.ids === null) return { conflicts: null };
  const groups = Array.isArray(value.groups) ? value.groups.filter(isRecord) : [];
  return {
    conflicts: groups.slice(0, MAX_CONFLICT_GROUPS).map((group) => ({
      ids: textList(group.ids).slice(0, MAX_GROUP_SIZE),
      reason: typeof group.reason === 'string' ? group.reason.slice(0, 200) : '',
    })),
  };
}

export function toMerged(value: unknown): Merged {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
}

export function toResults(value: unknown): VoteResults | null {
  if (!isRecord(value)) return null;
  const votes = toTally(value.votes);
  const firsts = toTally(value.firsts);
  return votes && firsts ? { votes, firsts } : null;
}

export function toBook(value: unknown): Book | null {
  if (!isRecord(value) || text(value.title) === '') return null;
  const synopsis = textOrNull(value.synopsis);
  return {
    title: text(value.title),
    synopsis,
    synopsisSource: synopsis === null ? null : oneOf(value.synopsisSource, SYNOPSIS_SOURCES),
    synopsisUrl: textOrNull(value.synopsisUrl),
    coverUrl: textOrNull(value.coverUrl),
    // Older nominations were saved before covers named their source,
    // and before they had a page count.
    coverSourceUrl: textOrNull(value.coverSourceUrl),
    pages: isPageCount(value.pages) ? value.pages : null,
  };
}

/** A whole number from 1 up to `max`, or zero for anything else. */
function countUpTo(value: unknown, max: number): number {
  const number = count(value);
  return number <= max ? number : 0;
}

/** Null unless every part of the record is usable: a broken one is no PDF at all. */
export function toAttachedPdf(value: unknown): AttachedPdf | null {
  if (!isRecord(value)) return null;
  const pdf = {
    id: text(value.id),
    name: text(value.name).slice(0, MAX_PDF_NAME),
    size: countUpTo(value.size, MAX_PDF_BYTES),
    chunks: countUpTo(value.chunks, MAX_PDF_CHUNKS),
    pages: countUpTo(value.pages, MAX_PDF_PAGES),
  };
  const usable = pdf.id !== '' && pdf.name !== '' && pdf.size * pdf.chunks * pdf.pages > 0;
  return usable ? pdf : null;
}

function toWinner(value: unknown): Winner | null {
  if (!isRecord(value)) return null;
  const book = toBook(value.book);
  const method = oneOf(value.method, METHODS);
  const decidedAt = dateOrNull(value.decidedAt);
  const nominationId = text(value.nominationId);
  if (!book || !method || !decidedAt || nominationId === '') return null;
  return {
    nominationId,
    book,
    method,
    decidedAt,
    drawnFrom: textList(value.drawnFrom),
    // Set later by the reading's nominator, so older winners have neither.
    display: oneOf(value.display, SYNOPSIS_DISPLAYS) ?? 'text',
    pdfUrl: textOrNull(value.pdfUrl),
    pdf: toAttachedPdf(value.pdf),
    pdfAttachedAt: dateOrNull(value.pdfAttachedAt),
    pdfEn: toAttachedPdf(value.pdfEn),
    pdfEnAttachedAt: dateOrNull(value.pdfEnAttachedAt),
  };
}

export function toCycle(id: string, data: Data): Cycle | null {
  const status = oneOf(data.status, CYCLE_STATUSES);
  const createdAt = dateOrNull(data.createdAt);
  if (!status || !createdAt) return null;
  return {
    id,
    number: count(data.number),
    status,
    responses: count(data.responses),
    nominationIds: textList(data.nominationIds),
    nominationDeadline: dateOrNull(data.nominationDeadline),
    votingDeadline: dateOrNull(data.votingDeadline),
    createdAt,
    options: textList(data.options),
    ballots: count(data.ballots),
    votingOpenedAt: dateOrNull(data.votingOpenedAt),
    votingClosedAt: dateOrNull(data.votingClosedAt),
    results: toResults(data.results),
    winner: toWinner(data.winner),
    readingStartedAt: dateOrNull(data.readingStartedAt),
    finishedReaders: count(data.finishedReaders),
    finishedAt: dateOrNull(data.finishedAt),
    review: toReview(data.review),
    merged: toMerged(data.merged),
    letGo: textList(data.letGo),
    letGoAt: dateOrNull(data.letGoAt),
    flagged: textList(data.flagged),
  };
}

export function toNomination(id: string, data: Data): Nomination | null {
  const book = toBook(data.book);
  return book ? { id, book } : null;
}

/** Missing settings mean "not set up yet": zero members, so nothing advances on its own. */
export function toSettings(data: Data | null): ClubSettings {
  return { members: count(data?.members) };
}

export function toOwnAnswer(data: Data): OwnAnswer {
  const nominationId = textOrNull(data.nominationId);
  return nominationId ? { kind: 'nominated', nominationId } : { kind: 'passed' };
}

export function toMember(uid: string, data: Data): MemberProfile {
  return { uid, name: text(data.name) || 'Leitor', photoURL: textOrNull(data.photoURL) };
}

/** A member's availability, by their uid; days that are not as stored are left out. */
export function toAvailability(uid: string, data: Data): MemberAvailability {
  return { uid, slots: decodeDays(data.days) };
}

export function toAllowlistEntry(email: string, data: Data): AllowlistEntry {
  return { email, isAdmin: data.admin === true };
}
