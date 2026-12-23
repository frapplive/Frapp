import type { KeyboardEvent } from "react";

/**
 * Escape in a pane beside the page: does what the pane's leftmost way out
 * does, once nothing inside it (a menu, an edit) has used the key. A
 * thread's, New's and Frapp Intelligence's panes share it.
 */
export function paneEscape(
  leave: () => void,
): (event: KeyboardEvent<HTMLElement>) => void {
  return (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (event.nativeEvent.isComposing) return;
    // A menu or a dialog drawn elsewhere still bubbles its keys here
    // through React; its own Escape closes only it.
    if (!event.currentTarget.contains(event.target as Node)) return;
    event.preventDefault();
    leave();
  };
}
