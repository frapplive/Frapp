/**
 * Scrolls one container so `node` sits where `block` asks, and nothing else.
 *
 * `Element.scrollIntoView` scrolls every scrollable ancestor, and a box with
 * `overflow: hidden` is still one: when the list can't scroll any further
 * (the row is near its end, or it is short), the browser goes on to scroll
 * the window frame and the panes, and the whole app shifts up or sideways
 * with nothing to scroll it back. The new tree's own scrolls to a row go
 * through here instead (a lint rule holds it). cmdk's lists still call
 * scrollIntoView for the highlighted option with block "nearest", which
 * only moves an ancestor when the option is outside it.
 */
export function scrollWithin(
  node: Element | null | undefined,
  {
    block = "nearest",
    behavior = "auto",
    container,
  }: {
    block?: ScrollLogicalPosition;
    behavior?: ScrollBehavior;
    /** The list that scrolls; the nearest scrolling ancestor when left out. */
    container?: HTMLElement | null;
  } = {},
): void {
  if (!node) return;
  const box = container ?? scrollerOf(node);
  if (!box) return;
  const outer = box.getBoundingClientRect();
  const inner = node.getBoundingClientRect();
  // The node's top inside the box's scrolled content.
  const top = inner.top - outer.top - box.clientTop + box.scrollTop;
  const room = box.clientHeight;
  let target: number;
  switch (block) {
    case "start":
      target = top;
      break;
    case "center":
      target = top - (room - inner.height) / 2;
      break;
    case "end":
      target = top - room + inner.height;
      break;
    default: {
      const above = top < box.scrollTop;
      const below = top + inner.height > box.scrollTop + room;
      if (!above && !below) return;
      target = above ? top : top - room + inner.height;
    }
  }
  const most = Math.max(0, box.scrollHeight - room);
  box.scrollTo({ top: Math.min(Math.max(0, target), most), behavior });
}

/** The nearest ancestor that scrolls up and down on its own. */
export function scrollerOf(node: Element): HTMLElement | null {
  for (let at = node.parentElement; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if (overflowY === "auto" || overflowY === "scroll") return at;
  }
  return null;
}
