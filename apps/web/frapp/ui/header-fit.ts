import { size } from "@repo/theme/tokens";

/**
 * Whether a pane header's controls crowd its title (#6763): the row runs
 * past the header's edge, or any of the page's name is cut, which gives way
 * last. `title` is the title's own item in the header (the box holding its
 * floor), so its parent is the header's row.
 *
 * Its own file so a spec can say what the layout would be: jsdom lays
 * nothing out, and every width it reads is 0.
 */
export function titleCrowded(title: HTMLElement): boolean {
  return (
    rowOverflows(title) ||
    isCut(title) ||
    [...title.querySelectorAll<HTMLElement>("h1, h1 *")].some(isCut)
  );
}

/** Whether words drawn in `node` don't fit it. Words only heard always do. */
const isCut = (node: HTMLElement): boolean =>
  node.clientWidth > 1 && node.scrollWidth > node.clientWidth + 1;

/**
 * Whether the header's controls run past its edge, where nobody can reach
 * them. A header that is only narrow folds for this alone: a cut title there
 * still has room beside it.
 */
export function rowOverflows(title: HTMLElement): boolean {
  const row = title.parentElement;
  return row !== null && row.scrollWidth > row.clientWidth + 1;
}

/**
 * Whether a button in `slot`, the page's main actions, cuts its words: one
 * with no symbol to fold to does, rather than run past a tight header's edge.
 */
export const wordsCut = (slot: HTMLElement | null): boolean =>
  slot !== null && [...slot.querySelectorAll("span")].some(isCut);

/**
 * How wide the header stands this moment, which its observer says only after
 * the page is drawn. 0 is a header out of sight, under what was opened over
 * its page: every width in it is 0, which says nothing of its room.
 */
export const widthNow = (header: HTMLElement | null): number =>
  header?.clientWidth ?? 0;

/** Whether the quiet words beside a name at the side don't fit. */
export const lineCut = (line: HTMLElement): boolean =>
  isCut(line) || [...line.querySelectorAll("p")].some(isCut);

/**
 * Whether a header has no room for its meta line's words and links: the
 * count is cut, or the search, which narrows for them first, is squeezed.
 */
export function metaLineCrowded(line: HTMLElement): boolean {
  const count = line.querySelector("p");
  return (count !== null && isCut(count)) || searchSqueezed(line);
}

/**
 * Whether the search in the header `part` is in has less room for its own
 * words than a title's floor: it narrows before anything else, and would go
 * on to nothing.
 */
export function searchSqueezed(part: HTMLElement): boolean {
  const search = part
    .closest("header")
    ?.querySelector<HTMLElement>('[role="searchbox"]');
  return Boolean(search && search.clientWidth < size.paneTitleFloor);
}
