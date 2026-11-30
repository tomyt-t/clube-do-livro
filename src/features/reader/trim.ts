import { WHOLE_PAGE, type Box } from './layout';
import type { PdfDocument } from './pdfjs';

/**
 * Finds where the text sits on the book's pages, so the reader can leave the
 * margins out and show it larger. A handful of ordinary pages are drawn small
 * and scanned for ink; every page then shows the same part, so the text
 * does not jump from one page to the next.
 */

/** Pages are drawn this wide to be scanned: enough to tell ink from paper. */
const SAMPLE_WIDTH = 140;
const SAMPLES = 10;
/** A channel darker than this is ink (paper is white, or close to it). */
const INK = 232;
/** A page inked almost edge to edge is a cover or a picture, not a page of text. */
const FULL_BLEED = 0.96;
/** Kept around the text, as a share of the page. */
const PADDING = 0.025;
/** Never more than this off each side, whatever was found. */
const MAX_TRIM = 0.24;
/** Trimming less than this in both directions is not worth changing the page. */
const WORTH_IT = 0.05;

/** Up to `count` pages spread through the middle of the book, where pages are ordinary. */
export function samplePages(pages: number, count = SAMPLES): number[] {
  if (pages <= count) return Array.from({ length: pages }, (_, index) => index + 1);
  const first = Math.ceil(pages * 0.12);
  const last = Math.floor(pages * 0.88);
  const step = (last - first) / (count - 1);
  return Array.from({ length: count }, (_, index) => Math.round(first + index * step));
}

/** The part of an image (RGBA pixels) that has ink; null for a blank one. */
export function inkBox(pixels: Uint8ClampedArray, width: number, height: number): Box | null {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      const ink = Math.min(pixels[at] ?? 255, pixels[at + 1] ?? 255, pixels[at + 2] ?? 255) < INK;
      if (!ink) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return null;
  return {
    x: left / width,
    y: top / height,
    width: (right - left + 1) / width,
    height: (bottom - top + 1) / height,
  };
}

const isFullBleed = (box: Box) => box.width >= FULL_BLEED && box.height >= FULL_BLEED;

/** The smallest box holding every page's text, leaving out covers and pictures. */
export function unionBox(boxes: readonly (Box | null)[]): Box | null {
  const text = boxes.filter((box): box is Box => box !== null && !isFullBleed(box));
  if (text.length === 0) return null;
  const left = Math.min(...text.map((box) => box.x));
  const top = Math.min(...text.map((box) => box.y));
  const right = Math.max(...text.map((box) => box.x + box.width));
  const bottom = Math.max(...text.map((box) => box.y + box.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * What shows of each page: the text with a little air around it, never
 * trimming too much. The whole page when there is little to gain.
 */
export function trimmedBox(text: Box | null): Box {
  if (text === null) return WHOLE_PAGE;
  const left = Math.min(Math.max(text.x - PADDING, 0), MAX_TRIM);
  const top = Math.min(Math.max(text.y - PADDING, 0), MAX_TRIM);
  const right = Math.max(Math.min(text.x + text.width + PADDING, 1), 1 - MAX_TRIM);
  const bottom = Math.max(Math.min(text.y + text.height + PADDING, 1), 1 - MAX_TRIM);
  const box = { x: left, y: top, width: right - left, height: bottom - top };
  const gain = Math.max(1 - box.width, 1 - box.height);
  return gain >= WORTH_IT ? box : WHOLE_PAGE;
}

const whole = new WeakMap<PdfDocument, Map<number, Promise<boolean>>>();

/**
 * Whether a page is a cover or a picture, inked edge to edge: those show
 * whole, margins and all, even while the text pages show trimmed. Looked at
 * once per page of a book.
 */
export function isFullBleedPage(document: PdfDocument, number: number): Promise<boolean> {
  const known = whole.get(document) ?? new Map<number, Promise<boolean>>();
  whole.set(document, known);
  const answer =
    known.get(number) ??
    inkOf(document, number)
      .then((box) => box !== null && isFullBleed(box))
      .catch(() => false);
  known.set(number, answer);
  return answer;
}

async function inkOf(document: PdfDocument, number: number): Promise<Box | null> {
  const page = await document.getPage(number);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: SAMPLE_WIDTH / base.width });
  const canvas = window.document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport }).promise;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return inkBox(data, canvas.width, canvas.height);
}

/** Where the text sits in this book; the whole page when it cannot tell. */
export async function findTextBox(document: PdfDocument): Promise<Box> {
  const boxes: (Box | null)[] = [];
  for (const number of samplePages(document.numPages)) {
    boxes.push(await inkOf(document, number));
  }
  return trimmedBox(unionBox(boxes));
}
