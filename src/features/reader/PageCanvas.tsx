import { useEffect, useRef } from 'react';

import { drawDensity, WHOLE_PAGE, type Box, type Size } from './layout';
import type { PdfDocument, PdfRenderTask } from './pdfjs';
import styles from './Reader.module.css';
import { isFullBleedPage } from './trim';

interface PageCanvasProps {
  document: PdfDocument;
  page: number;
  /** The space the page shows in. */
  size: Size;
  /** The part of the page that shows: all of it, or without its margins. */
  box: Box;
}

/**
 * Where a whole page goes so that `box` of it fills `space` without being
 * cut, centered when the two are not the same shape.
 */
function place(page: Size, space: Size, box: Box) {
  const scale = Math.min(
    space.width / (page.width * box.width),
    space.height / (page.height * box.height),
  );
  const width = page.width * scale;
  const height = page.height * scale;
  return {
    scale,
    width,
    height,
    left: (space.width - width * box.width) / 2 - box.x * width,
    top: (space.height - height * box.height) / 2 - box.y * height,
  };
}

/**
 * One page, drawn to fill its space. Each drawing goes to a canvas of its
 * own and takes the place of the last one only when finished, so the page
 * never shows half drawn (pdf.js also refuses two drawings on one canvas).
 */
export function PageCanvas({ document, page, size, box }: PageCanvasProps) {
  const holder = useRef<HTMLDivElement>(null);
  const { width, height } = size;
  const { x, y, width: shownWidth, height: shownHeight } = box;

  useEffect(() => {
    if (width <= 0 || height <= 0) return;
    const state = { live: true };
    // Asked again after every wait: the page may have changed meanwhile.
    const stale = () => !state.live;
    let task: PdfRenderTask | null = null;

    const draw = async () => {
      const proxy = await document.getPage(page);
      const trimmed = shownWidth < 1 || shownHeight < 1;
      // A cover or a picture shows whole, even among trimmed pages of text.
      const whole = trimmed && (await isFullBleedPage(document, page));
      if (stale()) return;
      const shown = whole ? WHOLE_PAGE : { x, y, width: shownWidth, height: shownHeight };
      const at = place(proxy.getViewport({ scale: 1 }), { width, height }, shown);
      const density = drawDensity(at, window.devicePixelRatio);
      const viewport = proxy.getViewport({ scale: at.scale * density });
      const canvas = window.document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      task = proxy.render({ canvas, viewport });
      await task.promise;
      if (stale()) return;
      Object.assign(canvas.style, {
        width: `${String(at.width)}px`,
        height: `${String(at.height)}px`,
        left: `${String(at.left)}px`,
        top: `${String(at.top)}px`,
      });
      holder.current?.replaceChildren(canvas);
    };

    draw().catch(() => {
      // A drawing cancelled by the next one, or the book was closed.
    });
    return () => {
      state.live = false;
      task?.cancel();
    };
  }, [document, page, width, height, x, y, shownWidth, shownHeight]);

  return (
    <div
      ref={holder}
      className={styles.page}
      style={{ width, height }}
      role="img"
      aria-label={`Página ${String(page)}`}
    />
  );
}
