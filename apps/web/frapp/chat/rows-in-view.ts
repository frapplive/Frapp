/** A drawn row the scroller shows any of: its place among the rows, and its box. */
export interface RowInView {
  index: number;
  box: DOMRect;
}

/**
 * The timeline's rows (`[data-row-index]`) with any of them on screen, top to
 * bottom, or the next one down when none is, as under a long Ask answer. A scroll event asks, so it measures only the rows it must: they
 * stand in order, and the first is found by halving. A member who has read
 * far back has thousands drawn, and measuring each one made scrolling stutter
 * (#9145).
 */
export function rowsInView(scroller: HTMLElement, view: DOMRect): RowInView[] {
  const rows = scroller.querySelectorAll<HTMLElement>("[data-row-index]");
  let from = 0;
  let to = rows.length;
  while (from < to) {
    const middle = (from + to) >> 1;
    if (rows[middle]!.getBoundingClientRect().bottom > view.top) to = middle;
    else from = middle + 1;
  }
  const inView: RowInView[] = [];
  for (let at = from; at < rows.length; at += 1) {
    const box = rows[at]!.getBoundingClientRect();
    if (box.top >= view.bottom && inView.length > 0) break;
    if (box.height > 0) {
      inView.push({ index: Number(rows[at]!.dataset.rowIndex), box });
    }
  }
  return inView;
}
