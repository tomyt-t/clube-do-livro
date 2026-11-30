/** Sizes in CSS pixels. */
export interface Size {
  width: number;
  height: number;
}

/** A part of a page, as fractions of its width and height. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const WHOLE_PAGE: Box = { x: 0, y: 0, width: 1, height: 1 };

export interface Fit extends Size {
  /** Two pages side by side. */
  spread: boolean;
}

/** Between two pages shown side by side. */
export const SPREAD_GAP = 40;
/** Narrower screens show one page: two would be too small to read. */
const SPREAD_MIN_WIDTH = 900;
/** Two pages are worth it only if each stays nearly as large as one alone. */
const SPREAD_MIN_SHARE = 0.92;

function contain(box: Size, aspect: number): Size {
  const width = Math.max(Math.min(box.width, box.height * aspect), 0);
  return { width, height: width / aspect };
}

/**
 * The size of a page that fills the stage without cutting anything, and
 * whether two fit side by side at about that size (a wide screen). `aspect`
 * is the width over the height of what shows of a page.
 */
export function fitPage(stage: Size, aspect: number): Fit {
  const single = contain(stage, aspect);
  const pair = contain({ width: (stage.width - SPREAD_GAP) / 2, height: stage.height }, aspect);
  const spread = stage.width >= SPREAD_MIN_WIDTH && pair.height >= single.height * SPREAD_MIN_SHARE;
  return { ...(spread ? pair : single), spread };
}

/** Width over height of the part of a page that shows. */
export function aspectOf(page: Size, box: Box): number {
  return (page.width * box.width) / (page.height * box.height);
}

/** Sharp on dense screens, within what a phone's canvas takes. */
const MAX_PIXELS = 6_000_000;
const MAX_DENSITY = 3;

/** Device pixels per CSS pixel to draw a page of this size with. */
export function drawDensity(page: Size, devicePixelRatio: number): number {
  const density = Math.min(Math.max(devicePixelRatio, 1), MAX_DENSITY);
  const area = page.width * page.height;
  return area * density * density > MAX_PIXELS ? Math.sqrt(MAX_PIXELS / area) : density;
}
