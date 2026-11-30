/** Routes live in the URL hash (`#/votacao`), so GitHub Pages needs no rewrites. */
export const PATHS = {
  reading: '/',
  election: '/votacao',
  history: '/historico',
  /** Only for the organizer; reached from the account menu. */
  admin: '/organizar',
  /** A reading's PDF, read on the site: `/ler/<rodada>`. It takes the whole window. */
  reader: '/ler',
} as const;

export function readerPath(cycleId: string): string {
  return `${PATHS.reader}/${cycleId}`;
}
