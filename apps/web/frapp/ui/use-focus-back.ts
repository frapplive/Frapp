"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

/** What holds the focus now, or `null` when nothing does. */
function focused(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body
    ? active
    : null;
}

/** What is being pressed: a menu's row goes with its menu, so its button. */
function pressed(): HTMLElement | null {
  const at = focused();
  const trigger = at?.closest('[role="menu"]')?.getAttribute("aria-labelledby");
  return trigger ? document.getElementById(trigger) : at;
}

/** Focuses `opener`, first showing the row whose hover controls it is in. */
function focusOn(opener: HTMLElement): void {
  opener.focus({ preventScroll: true });
  if (focused()) return;
  const row = opener.closest('[class~="fr:group"]');
  for (const near of row?.querySelectorAll<HTMLElement>("a[href], button") ??
    []) {
    near.focus({ preventScroll: true });
    if (!focused()) continue;
    opener.focus({ preventScroll: true });
    return;
  }
}

/** A pane, and what opened it. */
type Opened = { label: string | null; opener: HTMLElement | null };

/** The pane just gone and the one it had covered, until this change is drawn. */
let gone: (Opened & { over: Opened | null }) | null = null;

/**
 * Gives the focus back to what opened a pane when the pane closes with it, as
 * a dialog does, so someone on a keyboard carries on from the row or the
 * button they pressed (#8888). A close that leaves the focus somewhere (a form
 * it opened, the next row) leaves it there.
 *
 * Another pane can be drawn as this one goes. One it had covered (the members
 * under a thread) is only back, so this one has closed. Any other (a task's
 * Edit, the next page) has taken its place: the focus goes back to no one, and
 * the new pane keeps what opened the first, for its own close.
 */
export function useFocusBack(pane: RefObject<HTMLElement | null>): void {
  // As the pane is first drawn, before a field in it takes the focus.
  const [first] = useState(pressed);
  useLayoutEffect(() => {
    const drawn = pane.current;
    const label = () => drawn?.getAttribute("aria-label") ?? null;
    let opener = first;
    let over: Opened | null = null;
    if (gone?.over && gone.over.label === label()) {
      opener = gone.over.opener;
    } else if (gone) {
      if (opener?.isConnected)
        over = { label: gone.label, opener: gone.opener };
      else ({ opener, over } = gone);
      gone = null;
    }
    return () => {
      const back = opener && !drawn?.contains(opener) ? opener : null;
      const closed = { label: label(), opener: back, over };
      gone = closed;
      // Once the pane is gone and what it covered shows again.
      queueMicrotask(() => {
        if (gone !== closed) return;
        gone = null;
        if (!focused() && back?.isConnected) focusOn(back);
      });
    };
  }, [pane, first]);
}
