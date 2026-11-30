import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import { WHOLE_PAGE, type Box, type Size } from './layout';
import type { PdfDocument } from './pdfjs';
import { loadPrefs, savePrefs, type ReaderPrefs } from './prefs';
import { findTextBox } from './trim';

/** How long a resize must rest before the pages are drawn again at the new size. */
const SETTLE_MS = 120;

/**
 * The space pages have, inside the stage's padding, kept in step with the
 * window. A resize in progress is waited out, so pages are not redrawn at
 * each step of it.
 */
export function useStageSize(): [RefObject<HTMLDivElement | null>, Size] {
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });

  useEffect(() => {
    const element = stage.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    let timer: number | undefined;
    let measured = false;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () => {
          setSize({ width, height });
        },
        measured ? SETTLE_MS : 0,
      );
      measured = true;
    });
    observer.observe(element);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  return [stage, size];
}

/** The size of the book's pages, taken from the first one; null until known. */
export function usePageSize(document: PdfDocument): Size | null {
  const [size, setSize] = useState<Size | null>(null);
  useEffect(() => {
    let live = true;
    document
      .getPage(1)
      .then((page) => {
        const { width, height } = page.getViewport({ scale: 1 });
        if (live) setSize({ width, height });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [document]);
  return size;
}

/**
 * Where the text sits on this book's pages, looked for once, the first time
 * the margins are trimmed. Null while it is being looked for.
 */
export function useTextBox(document: PdfDocument, wanted: boolean): Box | null {
  const [box, setBox] = useState<Box | null>(null);
  const known = box !== null;
  useEffect(() => {
    if (!wanted || known) return;
    let live = true;
    findTextBox(document)
      .then((found) => {
        if (live) setBox(found);
      })
      .catch(() => {
        // The book still opens: with its margins, as it is.
        if (live) setBox(WHOLE_PAGE);
      });
    return () => {
      live = false;
    };
  }, [document, wanted, known]);
  return box;
}

/** How the person likes to read, remembered on this device. */
export function useReaderPrefs(): [ReaderPrefs, (change: Partial<ReaderPrefs>) => void] {
  const [prefs, setPrefs] = useState(loadPrefs);
  const change = useCallback((changed: Partial<ReaderPrefs>) => {
    setPrefs((current) => {
      const next = { ...current, ...changed };
      savePrefs(next);
      return next;
    });
  }, []);
  return [prefs, change];
}

/** How long the bars stay after showing up, before leaving the page alone. */
const LINGER_MS = 3500;

export interface Bars {
  shown: boolean;
  /** Shows them, to leave again in a moment. */
  show: () => void;
  /** Shows them for as long as they are in use. */
  hold: () => void;
  toggle: () => void;
}

/** The bars over the page: there at first, then out of the way until asked for. */
export function useBars(): Bars {
  const [shown, setShown] = useState(true);
  const timer = useRef<number | undefined>(undefined);

  const hold = useCallback(() => {
    window.clearTimeout(timer.current);
    setShown(true);
  }, []);

  const show = useCallback(() => {
    hold();
    timer.current = window.setTimeout(() => {
      setShown(false);
    }, LINGER_MS);
  }, [hold]);

  const toggle = useCallback(() => {
    window.clearTimeout(timer.current);
    setShown((current) => !current);
  }, []);

  useEffect(() => {
    timer.current = window.setTimeout(() => {
      setShown(false);
    }, LINGER_MS);
    return () => {
      window.clearTimeout(timer.current);
    };
  }, []);

  return { shown, show, hold, toggle };
}

/** Keeps the screen on while the book is open, where the device allows. */
export function useWakeLock() {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return;
    let live = true;
    let lock: WakeLockSentinel | null = null;

    const hold = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock
        .request('screen')
        .then((sentinel) => {
          if (live) lock = sentinel;
          else void sentinel.release();
        })
        .catch(() => {
          // Battery saver, or the tab is not in front: the screen dims as usual.
        });
    };

    hold();
    // The lock is dropped whenever the tab leaves the front.
    document.addEventListener('visibilitychange', hold);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release();
    };
  }, []);
}
