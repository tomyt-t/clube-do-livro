/**
 * What the reader remembers on this device: how each person likes to read,
 * and the page they stopped at in each book. Kept in the browser only.
 */

export interface ReaderPrefs {
  /** One page at a time, or two side by side like a book lying open. */
  pages: 1 | 2;
  /** With two pages: the page turns over on the way to the next two. */
  turnAnimation: boolean;
  /** Opens taking the whole screen, where the browser allows. */
  fullscreen: boolean;
}

const PREFS_KEY = 'clube:leitor';
/** Keyed by book: the cycle, and the language for a PDF not in Portuguese (see `bookKey`). */
const pageKey = (book: string) => `clube:leitor:pagina:${book}`;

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

export function defaultPrefs(): ReaderPrefs {
  return { pages: 1, turnAnimation: true, fullscreen: true };
}

export function loadPrefs(): ReaderPrefs {
  const defaults = defaultPrefs();
  try {
    const saved = JSON.parse(read(PREFS_KEY) ?? '{}') as Partial<
      Record<keyof ReaderPrefs, unknown>
    >;
    const flag = (value: unknown, fallback: boolean) =>
      typeof value === 'boolean' ? value : fallback;
    return {
      pages: saved.pages === 2 ? 2 : defaults.pages,
      turnAnimation: flag(saved.turnAnimation, defaults.turnAnimation),
      fullscreen: flag(saved.fullscreen, defaults.fullscreen),
    };
  } catch {
    return defaults;
  }
}

export function savePrefs(prefs: ReaderPrefs) {
  write(PREFS_KEY, JSON.stringify(prefs));
}

/** The page this device stopped at in a book; null when it never opened it. */
export function loadPage(book: string): number | null {
  const page = Number(read(pageKey(book)));
  return Number.isInteger(page) && page >= 1 ? page : null;
}

export function savePage(book: string, page: number) {
  write(pageKey(book), String(page));
}
