/** Each field sized here, and the width it was last sized at. */
const widths = new WeakMap<HTMLTextAreaElement, number>();
let observer: ResizeObserver | null = null;

/**
 * Sizes a growing text field to its lines; its class caps the height
 * (`fr:max-h-field-area`, `fr:max-h-field-area-tall` for Frapp
 * Intelligence's start box, or the chat composer's own
 * `fr:max-h-composer-field-max`, six lines since #7627), and past that it
 * scrolls. The chat composer and
 * Frapp Intelligence's field both grow this way. Called by whoever holds
 * the field's ref, after what it shows changes. From then on the field is
 * sized again by itself whenever its width changes (a narrower window, a
 * pane opened beside it), since its words wrap anew (#8605).
 */
export function growField(node: HTMLTextAreaElement | null): void {
  if (!node) return;
  size(node);
  if (typeof ResizeObserver === "undefined") return;
  observer ??= new ResizeObserver(onResize);
  // A field already watched is left as it is.
  observer.observe(node);
}

function size(node: HTMLTextAreaElement): void {
  node.style.height = "auto";
  // The words and their padding, and the edge of a field that draws one.
  const edges = node.offsetHeight - node.clientHeight;
  node.style.height = `${node.scrollHeight + edges}px`;
  widths.set(node, node.offsetWidth);
}

function onResize(entries: ResizeObserverEntry[]): void {
  for (const { target } of entries) {
    const node = target as HTMLTextAreaElement;
    if (!node.isConnected) {
      observer?.unobserve(node);
      continue;
    }
    // Its own growing changes only its height. Hidden, it has no width to
    // wrap at, and is read again when it shows.
    if (node.offsetWidth === 0 || node.offsetWidth === widths.get(node)) {
      continue;
    }
    // In the next frame: a height set in here would resize what is being
    // watched, which the browser reports as an error on the window.
    requestAnimationFrame(() => {
      if (node.isConnected && node.offsetWidth > 0) size(node);
    });
  }
}
