/** A drawn row the scroller shows any of: its place among the rows, and its box. */
export interface RowInView {
  index: number;
  box: DOMRect;
}

/**
 * The place among `rows` of the first that reaches below `top`, or their
 * number when none does. A scroll event asks, so it measures only the rows it
 * must: they stand in order, and it is found by halving. A member who has read
 * far back has thousands drawn, and measuring each one made scrolling stutter
 * (#9145).
 */
export function firstBelow(rows: ArrayLike<Element>, top: number): number {
  let from = 0;
  let to = rows.length;
  while (from < to) {
    const middle = (from + to) >> 1;
    if (rows[middle]!.getBoundingClientRect().bottom > top) to = middle;
    else from = middle + 1;
  }
  return from;
}

/**
 * The timeline's rows (`[data-row-index]`) with any of them on screen, top to
 * bottom, or the next one down when none is, as under a long Ask answer.
 */
export function rowsInView(scroller: HTMLElement, view: DOMRect): RowInView[] {
  const rows = scroller.querySelectorAll<HTMLElement>("[data-row-index]");
  const inView: RowInView[] = [];
  for (let at = firstBelow(rows, view.top); at < rows.length; at += 1) {
    const box = rows[at]!.getBoundingClientRect();
    if (box.top >= view.bottom && inView.length > 0) break;
    if (box.height > 0) {
      inView.push({ index: Number(rows[at]!.dataset.rowIndex), box });
    }
  }
  return inView;
}
