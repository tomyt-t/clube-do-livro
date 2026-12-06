import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';

import { useFullscreen } from './fullscreen';
import { fitPage, type Fit } from './layout';
import { PageCanvas } from './PageCanvas';
import { clampPage, leafCount, leafOf, pagesOn, turn } from './pages';
import type { PdfDocument } from './pdfjs';
import { loadPage, savePage } from './prefs';
import styles from './Reader.module.css';
import { BottomBar, TopBar } from './ReaderBars';
import {
  prefersReducedMotion,
  useBars,
  usePageSize,
  useReaderPrefs,
  useStageSize,
  useWakeLock,
} from './use-reader';
import { useReaderKeys, useTurnGestures } from './use-turning';

/** How long a page takes to turn over, both halves (see Reader.module.css). */
export const TURN_MS = 640;

/** A page turning over, on the way to the pair that starts at `to`. */
interface Turning {
  to: number;
  forward: boolean;
}

interface LeavesProps {
  document: PdfDocument;
  /** The first page of the leaf being read. */
  page: number;
  fit: Fit;
  turning: Turning | null;
  /** Two pages sit still and turn over; one page slides, following the finger. */
  stacked: boolean;
  track: RefObject<HTMLDivElement | null>;
}

type Role = 'current' | 'target' | 'aside';

/** The leaf being read, the one a page is turning over to, or one waiting beside them. */
function roleOf(leaf: number, current: number, target: number | null): Role {
  if (leaf === current) return 'current';
  return leaf === target ? 'target' : 'aside';
}

/**
 * The leaf being read and the ones on either side of it, already drawn, so
 * turning is instant. One page at a time, they sit in a row and slide. Two
 * at a time, they lie on top of each other like the pages of a book: only
 * the one being read shows, and a page turning over reveals the next.
 */
function Leaves({ document, page, fit, turning, stacked, track }: LeavesProps) {
  const pages = document.numPages;
  const current = leafOf(page, fit.spread);
  const target = turning ? leafOf(turning.to, fit.spread) : null;
  const last = leafCount(pages, fit.spread) - 1;
  const near = [current - 1, current, current + 1].filter((leaf) => leaf >= 0 && leaf <= last);
  const direction = turning?.forward ? 'forward' : 'back';

  return (
    <div
      ref={track}
      className={styles.track}
      data-stacked={stacked || undefined}
      data-turning={turning ? direction : undefined}
      style={{ '--turn': `${String(TURN_MS / 2)}ms` } as CSSProperties}
    >
      {near.map((leaf) => (
        <div
          key={`${fit.spread ? 'par' : 'uma'}-${String(leaf)}`}
          className={styles.leaf}
          style={{ '--at': leaf - current } as CSSProperties}
          data-role={roleOf(leaf, current, target)}
          aria-hidden={leaf !== current}
        >
          {pagesOn(leaf, pages, fit.spread).map((number) => (
            <PageCanvas key={number} document={document} page={number} size={fit} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** The page the reading is at: remembered on this device, per book (see `bookKey`). */
function useSavedPage(book: string, pages: number) {
  const [page, setPage] = useState(() => clampPage(loadPage(book) ?? 1, pages));
  useEffect(() => {
    savePage(book, page);
  }, [book, page]);
  return [page, setPage] as const;
}

/** A page turning over: it lands on its page once both halves of the turn are done. */
function useTurning(setPage: (page: number) => void) {
  const [turning, setTurning] = useState<Turning | null>(null);
  useEffect(() => {
    if (!turning) return;
    const timer = window.setTimeout(() => {
      setPage(turning.to);
      setTurning(null);
    }, TURN_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [turning, setPage]);
  return [turning, setTurning] as const;
}

interface Navigation {
  page: number;
  setPage: (page: number) => void;
  pages: number;
  spread: boolean;
  /** Two pages turn over, one leaf at a time; otherwise they change at once. */
  animated: boolean;
}

/** Turning leaves and jumping to a page, with the page turning over when asked to. */
function usePageTurns({ page, setPage, pages, spread, animated }: Navigation) {
  const [turning, setTurning] = useTurning(setPage);

  const go = (leaves: number) => {
    if (turning) return;
    const to = turn(page, leaves, pages, spread);
    if (to === page) return;
    if (animated && Math.abs(leaves) === 1) setTurning({ to, forward: leaves > 0 });
    else setPage(to);
  };
  const goTo = (target: number) => {
    setTurning(null);
    setPage(turn(clampPage(target, pages), 0, pages, spread));
  };
  const canTurn = (leaves: number) => turn(page, leaves, pages, spread) !== page;
  const stop = () => {
    setTurning(null);
  };

  return { turning, go, goTo, canTurn, stop };
}

interface ReaderProps {
  document: PdfDocument;
  /** The book on this device: its cycle, and its language when not Portuguese (see `bookKey`). */
  bookKey: string;
  title: string;
  onClose: () => void;
}

/**
 * The book's own pages, whole and as they are in the PDF, filling the
 * screen: one at a time, or two side by side. Pages turn instead of
 * scrolling: swipe, tap or click near an edge, use the arrow keys or the
 * wheel. The bars step aside while reading; a tap in the middle calls them.
 */
export function Reader({ document, bookKey, title, onClose }: ReaderProps) {
  const pages = document.numPages;
  const [prefs, changePrefs] = useReaderPrefs();
  const [page, setPage] = useSavedPage(bookKey, pages);
  const [stage, stageSize] = useStageSize();
  const track = useRef<HTMLDivElement>(null);
  const pageSize = usePageSize(document);
  const bars = useBars();
  const fullscreen = useFullscreen();
  useWakeLock();

  const spread = prefs.pages === 2;
  const animated = spread && prefs.turnAnimation && !prefersReducedMotion();
  const fit = pageSize ? fitPage(stageSize, pageSize.width / pageSize.height, spread) : null;
  const shown = pagesOn(leafOf(page, spread), pages, spread);
  const nav = usePageTurns({ page, setPage, pages, spread, animated });
  const { turning, go, goTo, canTurn, stop } = nav;

  const gestures = useTurnGestures(track, { turn: go, canTurn, tapMiddle: bars.toggle });
  useReaderKeys({
    turn: go,
    first: () => {
      goTo(1);
    },
    last: () => {
      goTo(pages);
    },
    toggleFullscreen: () => {
      changePrefs({ fullscreen: fullscreen.toggle() });
    },
    close: onClose,
  });

  const folio = `${shown.join('–')} / ${String(pages)}`;
  const progress = { transform: `scaleX(${String((shown.at(-1) ?? page) / pages)})` };

  return (
    <div className={styles.reader}>
      <div
        ref={stage}
        className={styles.stage}
        {...gestures}
        onPointerMove={(event) => {
          // A mouse on the move is looking for the controls.
          if (event.pointerType === 'mouse' && event.buttons === 0) bars.show();
          gestures.onPointerMove(event);
        }}
      >
        {fit && (
          <Leaves
            document={document}
            page={page}
            fit={fit}
            turning={turning}
            stacked={spread}
            track={track}
          />
        )}
      </div>
      <div className={styles.progress} style={progress} aria-hidden="true" />
      <TopBar
        bars={bars}
        title={title}
        prefs={prefs}
        onPrefs={(change) => {
          stop();
          changePrefs(change);
        }}
        fullscreen={fullscreen}
        onClose={onClose}
      />
      <BottomBar bars={bars} page={page} pages={pages} onPage={goTo} onTurn={go} />
      <p className={styles.folio} data-shown={!bars.shown} aria-hidden="true">
        {folio}
      </p>
      <p className="visually-hidden" aria-live="polite">
        Página {shown.join(' e ')} de {pages}
      </p>
    </div>
  );
}
