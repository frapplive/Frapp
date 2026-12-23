import { size } from "@repo/theme/tokens";

/**
 * Whether a pane header's controls crowd its title (#6763): the row runs
 * past the header's edge, or the title has been pressed to its floor and
 * still can't show whole. `title` is the title's own item in the header
 * (the box holding the floor), so its parent is the header's row.
 *
 * Its own file so a spec can say what the layout would be: jsdom lays
 * nothing out, and every width it reads is 0.
 */
export function titleCrowded(title: HTMLElement): boolean {
  if (rowOverflows(title)) return true;
  const text =
    title.tagName === "H1" || title.tagName === "BUTTON"
      ? title
      : (title.querySelector("h1") ?? title);
  const cut = text.scrollWidth > text.clientWidth + 1;
  return cut && title.clientWidth <= size.paneTitleFloor + 1;
}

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
 * Whether a header has no room for its meta line's words and links: the
 * count is cut, or the search, which narrows for them first, has less room
 * for its own words than a title's floor.
 */
export function metaLineCrowded(line: HTMLElement): boolean {
  const count = line.querySelector("p");
  if (count && count.scrollWidth > count.clientWidth + 1) return true;
  const search = line
    .closest("header")
    ?.querySelector<HTMLElement>('[role="searchbox"]');
  return Boolean(search && search.clientWidth < size.paneTitleFloor);
}
