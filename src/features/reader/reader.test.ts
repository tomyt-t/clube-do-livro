import { describe, expect, it } from 'vitest';

import { aspectOf, drawDensity, fitPage, WHOLE_PAGE } from './layout';
import { clampPage, leafCount, leafOf, pagesOn, turn } from './pages';
import { inkBox, samplePages, trimmedBox, unionBox } from './trim';

describe('leaves, one page at a time', () => {
  it('has a leaf per page', () => {
    expect(leafCount(212, false)).toBe(212);
    expect(leafOf(37, false)).toBe(36);
    expect(pagesOn(36, 212, false)).toEqual([37]);
  });

  it('turns a page at a time, stopping at both ends', () => {
    expect(turn(37, 1, 212, false)).toBe(38);
    expect(turn(37, -1, 212, false)).toBe(36);
    expect(turn(1, -1, 212, false)).toBe(1);
    expect(turn(212, 1, 212, false)).toBe(212);
  });
});

describe('leaves, two pages at a time', () => {
  it('leaves the first page alone, like a cover, then pairs 2-3, 4-5...', () => {
    expect(pagesOn(0, 212, true)).toEqual([1]);
    expect(pagesOn(1, 212, true)).toEqual([2, 3]);
    expect(pagesOn(106, 212, true)).toEqual([212]);
    expect(leafCount(212, true)).toBe(107);
    expect(leafCount(3, true)).toBe(2);
    expect(leafCount(1, true)).toBe(1);
  });

  it('finds the leaf of either page of a pair', () => {
    expect(leafOf(1, true)).toBe(0);
    expect(leafOf(2, true)).toBe(1);
    expect(leafOf(3, true)).toBe(1);
  });

  it('turns a pair at a time, landing on its first page', () => {
    expect(turn(1, 1, 212, true)).toBe(2);
    expect(turn(3, 1, 212, true)).toBe(4);
    expect(turn(4, -1, 212, true)).toBe(2);
    expect(turn(212, 1, 212, true)).toBe(212);
  });

  it('keeps the place when the screen changes between one page and two', () => {
    // Reading page 37 alone, the window widens: the pair holding it shows.
    expect(turn(37, 0, 212, true)).toBe(36);
    expect(turn(36, 0, 212, false)).toBe(36);
  });
});

describe('clampPage', () => {
  it('keeps a page inside the book', () => {
    expect(clampPage(0, 212)).toBe(1);
    expect(clampPage(500, 212)).toBe(212);
    expect(clampPage(37.4, 212)).toBe(37);
  });
});

describe('fitPage', () => {
  const book = 340 / 539;

  it('fills a phone held upright with one page', () => {
    const fit = fitPage({ width: 366, height: 760 }, book);
    expect(fit.spread).toBe(false);
    expect(fit.width).toBeCloseTo(366);
    expect(fit.height).toBeCloseTo(366 / book);
  });

  it('shows two pages on a wide screen, as tall as the screen', () => {
    const fit = fitPage({ width: 1500, height: 800 }, book);
    expect(fit.spread).toBe(true);
    expect(fit.height).toBeCloseTo(800);
  });

  it('keeps one page where two would be too small', () => {
    expect(fitPage({ width: 1000, height: 1100 }, book).spread).toBe(false);
    expect(fitPage({ width: 800, height: 400 }, book).spread).toBe(false);
  });

  it('measures what shows of a page, with or without its margins', () => {
    const page = { width: 340, height: 539 };
    expect(aspectOf(page, WHOLE_PAGE)).toBeCloseTo(book);
    expect(aspectOf(page, { x: 0.1, y: 0.1, width: 0.8, height: 0.9 })).toBeCloseTo(
      (340 * 0.8) / (539 * 0.9),
    );
  });
});

describe('drawDensity', () => {
  it('follows the screen, up to a limit', () => {
    expect(drawDensity({ width: 400, height: 640 }, 2)).toBe(2);
    expect(drawDensity({ width: 400, height: 640 }, 5)).toBe(3);
    expect(drawDensity({ width: 400, height: 640 }, 0.5)).toBe(1);
  });

  it('draws large pages with fewer pixels than the screen has', () => {
    const density = drawDensity({ width: 1600, height: 2400 }, 3);
    expect(density).toBeLessThan(3);
    expect(1600 * 2400 * density * density).toBeCloseTo(6_000_000);
  });
});

/** A white image with a dark rectangle, as RGBA pixels. */
function image(width: number, height: number, ink: [number, number, number, number] | null) {
  const pixels = new Uint8ClampedArray(width * height * 4).fill(255);
  if (!ink) return pixels;
  const [left, top, right, bottom] = ink;
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1)
      pixels.fill(20, (y * width + x) * 4, (y * width + x) * 4 + 3);
  }
  return pixels;
}

describe('trimming the margins', () => {
  it('finds where the ink is on a page', () => {
    expect(inkBox(image(10, 20, [2, 4, 7, 15]), 10, 20)).toEqual({
      x: 0.2,
      y: 0.2,
      width: 0.6,
      height: 0.6,
    });
    expect(inkBox(image(10, 20, null), 10, 20)).toBeNull();
  });

  it('holds the text of every page, leaving out covers and blank pages', () => {
    const left = { x: 0.1, y: 0.1, width: 0.7, height: 0.8 };
    const right = { x: 0.2, y: 0.12, width: 0.7, height: 0.75 };
    const cover = { x: 0, y: 0, width: 1, height: 1 };
    const union = unionBox([left, right, cover, null]);
    expect(union?.x).toBeCloseTo(0.1);
    expect(union?.y).toBeCloseTo(0.1);
    expect(union?.width).toBeCloseTo(0.8);
    expect(union?.height).toBeCloseTo(0.8);
    expect(unionBox([cover, null])).toBeNull();
  });

  it('leaves a little air around the text, and never trims too much', () => {
    const box = trimmedBox({ x: 0.15, y: 0.1, width: 0.7, height: 0.8 });
    expect(box.x).toBeCloseTo(0.125);
    expect(box.width).toBeCloseTo(0.75);

    const tiny = trimmedBox({ x: 0.45, y: 0.45, width: 0.1, height: 0.1 });
    expect(tiny.x).toBeCloseTo(0.24);
    expect(tiny.width).toBeCloseTo(0.52);
  });

  it('shows the whole page when there is little to gain, or nothing was found', () => {
    expect(trimmedBox({ x: 0.03, y: 0.03, width: 0.94, height: 0.94 })).toEqual(WHOLE_PAGE);
    expect(trimmedBox(null)).toEqual(WHOLE_PAGE);
  });

  it('samples ordinary pages, from the middle of the book', () => {
    expect(samplePages(4)).toEqual([1, 2, 3, 4]);
    const sampled = samplePages(212);
    expect(sampled).toHaveLength(10);
    expect(Math.min(...sampled)).toBeGreaterThan(20);
    expect(Math.max(...sampled)).toBeLessThan(190);
  });
});
