/** Sizes in CSS pixels. */
export interface Size {
  width: number;
  height: number;
}

export interface Fit extends Size {
  /** Two pages side by side. */
  spread: boolean;
}

function contain(box: Size, aspect: number): Size {
  const width = Math.max(Math.min(box.width, box.height * aspect), 0);
  return { width, height: width / aspect };
}

/**
 * The size of a page that fills the stage without cutting anything: the
 * whole stage for one page, half of it each for two side by side, meeting
 * at the spine like a book lying open. `aspect` is a page's width over its
 * height.
 */
export function fitPage(stage: Size, aspect: number, spread: boolean): Fit {
  const space = spread ? { width: stage.width / 2, height: stage.height } : stage;
  return { ...contain(space, aspect), spread };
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
