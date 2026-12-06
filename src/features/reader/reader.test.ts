// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import { readerPath } from '@/app/paths';

import { bookKey } from './languages';
import { drawDensity, fitPage } from './layout';
import { clampPage, leafCount, leafOf, pagesOn, turn } from './pages';
import { defaultPrefs, loadPage, loadPrefs, savePage, savePrefs } from './prefs';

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
    // Reading page 37 alone, the reader switches to two: the pair holding it shows.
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
    const fit = fitPage({ width: 366, height: 760 }, book, false);
    expect(fit.spread).toBe(false);
    expect(fit.width).toBeCloseTo(366);
    expect(fit.height).toBeCloseTo(366 / book);
  });

  it('gives each of two pages half the screen, meeting at the spine', () => {
    const fit = fitPage({ width: 1500, height: 800 }, book, true);
    expect(fit.spread).toBe(true);
    expect(fit.height).toBeCloseTo(800);
    expect(fit.width).toBeCloseTo(800 * book);
  });

  it('shows two pages when asked, even where they come out small', () => {
    const fit = fitPage({ width: 366, height: 760 }, book, true);
    expect(fit.spread).toBe(true);
    expect(fit.width).toBeCloseTo(183);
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

describe('reader preferences', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts with one page at a time, the turning animation ready for two', () => {
    expect(loadPrefs()).toEqual({ pages: 1, turnAnimation: true, fullscreen: true });
  });

  it('remembers two pages and the animation turned off', () => {
    savePrefs({ ...defaultPrefs(), pages: 2, turnAnimation: false });
    expect(loadPrefs()).toEqual({ pages: 2, turnAnimation: false, fullscreen: true });
  });

  it('ignores what an older reader saved', () => {
    localStorage.setItem('clube:leitor', JSON.stringify({ theme: 'night', trim: true }));
    expect(loadPrefs()).toEqual(defaultPrefs());
  });

  it('remembers the page apart for Portuguese and English, keeping older Portuguese bookmarks', () => {
    expect(readerPath('ciclo-1')).toBe('/ler/ciclo-1');
    expect(readerPath('ciclo-1', 'pt')).toBe('/ler/ciclo-1');
    expect(readerPath('ciclo-1', 'en')).toBe('/ler/ciclo-1/en');

    savePage(bookKey('ciclo-1', 'pt'), 37);
    savePage(bookKey('ciclo-1', 'en'), 14);
    expect(localStorage.getItem('clube:leitor:pagina:ciclo-1')).toBe('37');
    expect(loadPage(bookKey('ciclo-1', 'pt'))).toBe(37);
    expect(loadPage(bookKey('ciclo-1', 'en'))).toBe(14);
  });
});
