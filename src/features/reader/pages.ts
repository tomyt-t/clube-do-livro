/**
 * Which pages show together. One at a time, each page is a leaf. Two at a
 * time, the first page stands alone like a cover, then 2-3, 4-5..., as in a
 * printed book lying open.
 */

export function leafCount(pages: number, spread: boolean): number {
  return spread ? Math.floor(pages / 2) + 1 : pages;
}

/** The leaf a page is on, counting from zero. */
export function leafOf(page: number, spread: boolean): number {
  return spread ? Math.floor(page / 2) : page - 1;
}

/** The pages on a leaf, left to right. */
export function pagesOn(leaf: number, pages: number, spread: boolean): number[] {
  if (!spread) return [leaf + 1];
  if (leaf === 0) return [1];
  return [leaf * 2, leaf * 2 + 1].filter((page) => page <= pages);
}

export function clampPage(page: number, pages: number): number {
  return Math.min(Math.max(Math.round(page), 1), Math.max(pages, 1));
}

/** The page reached by turning `leaves` forward (or back, when negative). */
export function turn(page: number, leaves: number, pages: number, spread: boolean): number {
  const last = leafCount(pages, spread) - 1;
  const leaf = Math.min(Math.max(leafOf(page, spread) + leaves, 0), last);
  return pagesOn(leaf, pages, spread)[0] ?? page;
}
