import type { PdfLanguage } from '@/domain/pdf';
import type { CycleId } from '@/domain/types';

/** How the site names the language of each PDF. */
export const LANGUAGE_NAMES: Readonly<Record<PdfLanguage, string>> = {
  pt: 'português',
  en: 'inglês',
};

/**
 * What this device keys a book by (the page it stopped at, its local copy):
 * the cycle alone for the PDF in Portuguese, as before there were two, so
 * nothing kept earlier is lost; the cycle and the language otherwise.
 */
export function bookKey(cycleId: CycleId, language: PdfLanguage): string {
  return language === 'pt' ? cycleId : `${cycleId}.${language}`;
}
