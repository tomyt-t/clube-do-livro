import { useEffect, useRef } from 'react';

import { drawDensity, type Size } from './layout';
import type { PdfDocument, PdfRenderTask } from './pdfjs';
import styles from './Reader.module.css';

interface PageCanvasProps {
  document: PdfDocument;
  page: number;
  /** The space the page shows in. */
  size: Size;
}

/** The scale and place of a whole page that fills `space` without being cut, centered. */
function place(page: Size, space: Size) {
  const scale = Math.min(space.width / page.width, space.height / page.height);
  const width = page.width * scale;
  const height = page.height * scale;
  return {
    scale,
    width,
    height,
    left: (space.width - width) / 2,
    top: (space.height - height) / 2,
  };
}

/**
 * One page of the PDF, drawn whole and as it is in the file. Each drawing
 * goes to a canvas of its own and takes the place of the last one only when
 * finished, so the page never shows half drawn (pdf.js also refuses two
 * drawings on one canvas).
 */
export function PageCanvas({ document, page, size }: PageCanvasProps) {
  const holder = useRef<HTMLDivElement>(null);
  const { width, height } = size;

  useEffect(() => {
    if (width <= 0 || height <= 0) return;
    const state = { live: true };
    // Asked again after every wait: the page may have changed meanwhile.
    const stale = () => !state.live;
    let task: PdfRenderTask | null = null;

    const draw = async () => {
      const proxy = await document.getPage(page);
      if (stale()) return;
      const at = place(proxy.getViewport({ scale: 1 }), { width, height });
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
  }, [document, page, width, height]);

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
