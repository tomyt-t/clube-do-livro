import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';

import type { CycleId } from '@/domain/types';

import { useFullscreen } from './fullscreen';
import { aspectOf, fitPage, SPREAD_GAP, WHOLE_PAGE, type Box, type Fit } from './layout';
import { PageCanvas } from './PageCanvas';
import { clampPage, leafCount, leafOf, pagesOn, turn } from './pages';
import type { PdfDocument } from './pdfjs';
import { loadPage, savePage } from './prefs';
import styles from './Reader.module.css';
import { BottomBar, TopBar } from './ReaderBars';
import {
  useBars,
  usePageSize,
  useReaderPrefs,
  useStageSize,
  useTextBox,
  useWakeLock,
} from './use-reader';
import { useReaderKeys, useTurnGestures } from './use-turning';

interface LeavesProps {
  document: PdfDocument;
  /** The first page of the leaf being read. */
  page: number;
  fit: Fit;
  box: Box;
  track: RefObject<HTMLDivElement | null>;
}

/**
 * The leaf being read and the ones on either side of it, already drawn, so
 * turning is instant. They sit in a row and slide: the row's place in it is
 * all that changes when a page turns.
 */
function Leaves({ document, page, fit, box, track }: LeavesProps) {
  const pages = document.numPages;
  const current = leafOf(page, fit.spread);
  const last = leafCount(pages, fit.spread) - 1;
  const near = [current - 1, current, current + 1].filter((leaf) => leaf >= 0 && leaf <= last);

  return (
    <div ref={track} className={styles.track}>
      {near.map((leaf) => (
        <div
          key={`${fit.spread ? 'par' : 'uma'}-${String(leaf)}`}
          className={styles.leaf}
          style={{ '--at': leaf - current, gap: SPREAD_GAP } as CSSProperties}
          aria-hidden={leaf !== current}
        >
          {pagesOn(leaf, pages, fit.spread).map((number) => (
            <PageCanvas key={number} document={document} page={number} size={fit} box={box} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** The page the reading is at: remembered on this device, per book. */
function useSavedPage(cycleId: CycleId, pages: number) {
  const [page, setPage] = useState(() => clampPage(loadPage(cycleId) ?? 1, pages));
  useEffect(() => {
    savePage(cycleId, page);
  }, [cycleId, page]);
  return [page, setPage] as const;
}

interface ReaderProps {
  document: PdfDocument;
  cycleId: CycleId;
  title: string;
  onClose: () => void;
}

/**
 * The book, a page at a time, filling the screen. Pages turn instead of
 * scrolling: swipe, tap or click near an edge, use the arrow keys or the
 * wheel. The bars step aside while reading; a tap in the middle calls them.
 */
export function Reader({ document, cycleId, title, onClose }: ReaderProps) {
  const pages = document.numPages;
  const [prefs, changePrefs] = useReaderPrefs();
  const [page, setPage] = useSavedPage(cycleId, pages);
  const [stage, stageSize] = useStageSize();
  const track = useRef<HTMLDivElement>(null);
  const pageSize = usePageSize(document);
  const textBox = useTextBox(document, prefs.trim);
  const bars = useBars();
  const fullscreen = useFullscreen();
  useWakeLock();

  // With the margins off, pages wait for the text to be found: they never show at one size, then another.
  const box = prefs.trim ? textBox : WHOLE_PAGE;
  const fit = pageSize && box ? fitPage(stageSize, aspectOf(pageSize, box)) : null;
  const spread = fit?.spread ?? false;
  const shown = pagesOn(leafOf(page, spread), pages, spread);

  const go = (leaves: number) => {
    setPage((current) => turn(current, leaves, pages, spread));
  };
  const goTo = (target: number) => {
    setPage(turn(clampPage(target, pages), 0, pages, spread));
  };
  const canTurn = (leaves: number) => turn(page, leaves, pages, spread) !== page;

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
    <div className={styles.reader} data-theme={prefs.theme}>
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
        {fit && box && <Leaves document={document} page={page} fit={fit} box={box} track={track} />}
      </div>
      <div className={styles.progress} style={progress} aria-hidden="true" />
      <TopBar
        bars={bars}
        title={title}
        prefs={prefs}
        onPrefs={changePrefs}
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
