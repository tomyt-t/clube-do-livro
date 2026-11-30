import { canChangePdf, isPdfExpired, MAX_PDF_PAGES, pdfProblem, splitPdf } from '@/domain/pdf';
import { isReadingNominator } from '@/domain/review';
import type { CycleId, MemberId } from '@/domain/types';

import { BackendError, type ClubPort, type FlowPort, type PdfUpload } from '../backend';

import { deny, pause, requireMember, requireSelf, type DemoContext } from './context';

type PdfActions = Pick<ClubPort, 'attachReadingPdf' | 'removeReadingPdf' | 'readReadingPdf'>;

const GONE = 'O PDF desta leitura mudou ou não está mais disponível. Volte e tente de novo.';

/** Mirrors the rules' `holdsPdf`: only the reading's nominator, while its PDF can still change. */
function assertHoldsPdf(context: DemoContext, cycleId: CycleId, uid: MemberId) {
  requireSelf(context, uid);
  const state = context.store.current;
  const cycle = state.cycles[cycleId] ?? deny();
  const answer = state.answers[cycleId]?.[uid] ?? null;
  if (!isReadingNominator(answer, cycle) || !canChangePdf(cycle)) deny();
}

/** Mirrors the rules' `isPdf`: a real PDF, within the size and page limits. */
function isValidUpload({ bytes, pages }: PdfUpload): boolean {
  const counted = Number.isInteger(pages) && pages >= 1 && pages <= MAX_PDF_PAGES;
  return counted && pdfProblem(bytes) === null;
}

export function pdfActions(context: DemoContext): PdfActions {
  const { store, files } = context;

  return {
    attachReadingPdf: async ({ cycleId, uid, file, onProgress }) => {
      await pause(context);
      assertHoldsPdf(context, cycleId, uid);
      if (!isValidUpload(file)) throw new BackendError('invalid-data', 'PDF inválido.');
      const id = crypto.randomUUID();
      files.set(cycleId, { id, bytes: file.bytes.slice() });
      onProgress?.(1);
      store.update((state) => {
        const winner = state.cycles[cycleId]?.winner;
        if (!winner) return;
        winner.pdf = {
          id,
          name: file.name,
          size: file.bytes.length,
          chunks: splitPdf(file.bytes).length,
          pages: file.pages,
        };
        winner.pdfAttachedAt ??= new Date();
      });
    },

    removeReadingPdf: async ({ cycleId, uid }) => {
      await pause(context);
      assertHoldsPdf(context, cycleId, uid);
      files.delete(cycleId);
      store.update((state) => {
        const winner = state.cycles[cycleId]?.winner;
        if (winner) winner.pdf = null;
      });
    },

    readReadingPdf: async ({ cycleId, pdf, onProgress }) => {
      await pause(context);
      requireMember(context);
      const file = files.get(cycleId);
      if (file?.id !== pdf.id) throw new BackendError('unavailable', GONE);
      onProgress?.(1);
      return file.bytes.slice();
    },
  };
}

/** Mirrors `dropsExpiredPdf`: any member, once the reading after the book is over. */
export function dropExpiredPdf(context: DemoContext): FlowPort['dropReadingPdf'] {
  return async (cycleId) => {
    await pause(context);
    requireMember(context);
    const state = context.store.current;
    const cycle = state.cycles[cycleId] ?? deny();
    if (!isPdfExpired(Object.values(state.cycles), cycle)) deny();
    context.files.delete(cycleId);
    context.store.update((draft) => {
      const winner = draft.cycles[cycleId]?.winner;
      if (winner) winner.pdf = null;
    });
  };
}
