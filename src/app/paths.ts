import type { PdfLanguage } from '@/domain/pdf';

/** Every page has an address of its own (`/votacao`); see `vite-plugins/spa-fallback.ts`. */
export const PATHS = {
  reading: '/',
  /** When people can meet to close the book being read. */
  meetings: '/reunioes',
  election: '/votacao',
  history: '/historico',
  /** Only for the organizer; reached from the account menu. */
  admin: '/organizar',
  /**
   * A reading's PDF, read on the site: `/ler/<rodada>` for the one in
   * Portuguese, `/ler/<rodada>/en` for the one in English. It takes the whole window.
   */
  reader: '/ler',
} as const;

export function readerPath(cycleId: string, language: PdfLanguage = 'pt'): string {
  const path = `${PATHS.reader}/${cycleId}`;
  return language === 'pt' ? path : `${path}/${language}`;
}
