import type { CycleId } from '@/domain/types';

/**
 * What the reader remembers on this device: how each person likes to read,
 * and the page they stopped at in each book. Kept in the browser only.
 */

export type ReaderTheme = 'paper' | 'white' | 'night';

export const READER_THEMES: readonly ReaderTheme[] = ['paper', 'white', 'night'];

export interface ReaderPrefs {
  theme: ReaderTheme;
  /** Trims the page's margins, so the text shows larger. */
  trim: boolean;
  /** Opens taking the whole screen, where the browser allows. */
  fullscreen: boolean;
}

const PREFS_KEY = 'clube:leitor';
const pageKey = (cycleId: CycleId) => `clube:leitor:pagina:${cycleId}`;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private windows may refuse: the reader works, it just forgets.
  }
}

function prefersDark(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}

export function defaultPrefs(): ReaderPrefs {
  return { theme: prefersDark() ? 'night' : 'paper', trim: true, fullscreen: true };
}

export function loadPrefs(): ReaderPrefs {
  const defaults = defaultPrefs();
  try {
    const saved = JSON.parse(read(PREFS_KEY) ?? '{}') as Partial<
      Record<keyof ReaderPrefs, unknown>
    >;
    return {
      theme: READER_THEMES.find((theme) => theme === saved.theme) ?? defaults.theme,
      trim: typeof saved.trim === 'boolean' ? saved.trim : defaults.trim,
      fullscreen: typeof saved.fullscreen === 'boolean' ? saved.fullscreen : defaults.fullscreen,
    };
  } catch {
    return defaults;
  }
}

export function savePrefs(prefs: ReaderPrefs) {
  write(PREFS_KEY, JSON.stringify(prefs));
}

/** The page this device stopped at in a book; null when it never opened it. */
export function loadPage(cycleId: CycleId): number | null {
  const page = Number(read(pageKey(cycleId)));
  return Number.isInteger(page) && page >= 1 ? page : null;
}

export function savePage(cycleId: CycleId, page: number) {
  write(pageKey(cycleId), String(page));
}
