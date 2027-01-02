"use client";

import {
  useEffectEvent,
  useLayoutEffect,
  useState,
  type RefObject,
} from "react";
import { WEB_PRESS_NAME_ATTRIBUTE } from "@repo/observability";
import { lastInputWasPointer } from "@repo/ui/web/last-input";

/** What holds the focus now, or `null` when nothing does. */
function focused(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body
    ? active
    : null;
}

/** What had the focus before each pane that took it (`useTakesFocus`). */
const before = new WeakMap<Element, HTMLElement>();

/** What is being pressed: a menu's row goes with its menu, so its button. */
function pressed(): HTMLElement | null {
  const at = focused();
  const had = at && before.get(at);
  if (had) return had;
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

const wordsOf = (control: Element) =>
  control.getAttribute("aria-label") ?? control.textContent;

/**
 * `opener`, or the same control drawn again since: the sidebar folds to its
 * symbols for a page with the whole window, and draws its rows afresh after.
 */
function drawnNow(opener: HTMLElement): HTMLElement | null {
  if (opener.isConnected) return opener;
  const name = opener.getAttribute(WEB_PRESS_NAME_ATTRIBUTE);
  if (!name) return null;
  const alike = [
    ...document.querySelectorAll<HTMLElement>(
      `[${WEB_PRESS_NAME_ATTRIBUTE}="${CSS.escape(name)}"]`,
    ),
  ];
  return (
    alike.find((control) => wordsOf(control) === wordsOf(opener)) ??
    // Its words can have moved on ("in 5 minutes").
    (alike.length === 1 ? alike[0]! : null)
  );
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
 * under a thread) is only back, so this one has closed. So is one drawn afresh
 * on a page that was come back to (`cameBack`). Any other (a task's Edit, the
 * next page) has taken its place: the focus goes back to no one, and the new
 * pane keeps what opened the first, for its own close.
 */
export function useFocusBack(
  pane: RefObject<HTMLElement | null>,
  cameBack: () => boolean = () => false,
): void {
  // As the pane is first drawn, before a field in it takes the focus.
  const [first] = useState(pressed);
  const isBack = useEffectEvent(cameBack);
  useLayoutEffect(() => {
    const drawn = pane.current;
    const label = () => drawn?.getAttribute("aria-label") ?? null;
    let opener = first;
    let over: Opened | null = null;
    if (gone?.over && gone.over.label === label()) {
      opener = gone.over.opener;
    } else if (gone && !opener?.isConnected && isBack()) {
      // What was pressed went with the one that closed, which gives the focus
      // to what opened it.
      opener = null;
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
        const control = back && drawnNow(back);
        if (!focused() && control) focusOn(control);
      });
    };
  }, [pane, first]);
}

/**
 * Gives the focus to a pane opened by the keyboard, so the next Tab is in it
 * and a screen reader says its name, rather than on past everything between
 * it and what was pressed. A mouse moves no focus, a field the page opens
 * with keeps it, and `keeps` is what was pressed wanting it still (a list
 * walked with the arrow keys). `useFocusBack` gives it back.
 */
export function useTakesFocus(
  pane: RefObject<HTMLElement | null>,
  opened: boolean,
  keeps: (pressed: HTMLElement) => boolean,
): void {
  // As the pane is first drawn, before what was pressed can go.
  const [first] = useState(() => (opened ? pressed() : null));
  const take = useEffectEvent(() => {
    const drawn = pane.current;
    if (!drawn || !first || lastInputWasPointer() || keeps(first)) return;
    if (drawn.contains(document.activeElement)) return;
    before.set(drawn, first);
    drawn.focus({ preventScroll: true });
  });
  useLayoutEffect(() => take(), []);
}
