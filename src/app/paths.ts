/** Every page has an address of its own (`/votacao`); see `vite-plugins/spa-fallback.ts`. */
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
