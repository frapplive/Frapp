"use client";

import {
  useCallback,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type RefCallback,
  type RefObject,
} from "react";
import { useKeptMemory } from "@repo/hooks/kept-view";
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

/** What had the focus before each pane or layer that took it. */
const before = new WeakMap<Element, HTMLElement>();

/**
 * `control`, or what opened the list it is in (a menu, Search, the bell's
 * panel), which goes with it. `box` is a window `control` is at home in.
 */
function staying(control: HTMLElement, box?: HTMLElement): HTMLElement | null {
  const layer = control.closest('[role="menu"], [role="dialog"]');
  if (!layer || layer === box) return control;
  const had = before.get(layer);
  if (had) return had;
  // Its button: a menu is named for it, and a panel is what it controls.
  const menuFor =
    layer.role === "menu" && layer.getAttribute("aria-labelledby");
  return (
    document.querySelector<HTMLElement>(
      menuFor
        ? `#${CSS.escape(menuFor)}`
        : `[aria-controls="${CSS.escape(layer.id)}"]`,
    ) ?? control
  );
}

/** What is being pressed, for the focus to go back to. */
function pressedNow(): HTMLElement | null {
  const at = focused();
  return at && (before.get(at) ?? staying(at));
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

/**
 * What opened what is being drawn: what is being pressed, or where that went
 * with the window it was in (a result of Search) a moment before, what opened
 * that window.
 */
export const openedFrom = (): HTMLElement | null =>
  pressedNow() ?? gone?.opener ?? null;

/** Gives the focus back to `opener`, where it is still drawn. */
export function giveFocusTo(opener: HTMLElement): void {
  const control = drawnNow(opener);
  if (control) focusOn(control);
}

/** A pane, and what opened it. */
type Opened = { label: string | null; opener: HTMLElement | null };

/** The pane just gone and the one it had covered, until this change is drawn. */
type Gone = Opened & { drawn: HTMLElement | null; over: Opened | null };

let gone: Gone | null = null;

/**
 * Whether `opener` can't be gone back to from the pane that takes the place of
 * `was`: it was in `was`, or is what opened that one too. One that went for
 * another reason (the pane under a form at its side puts its buttons away)
 * will be drawn again.
 */
const wentWith = (was: Gone, opener: HTMLElement | null): boolean =>
  !opener ||
  (!opener.isConnected &&
    (opener === was.opener || Boolean(was.drawn?.contains(opener))));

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
  {
    orElse,
    cameBack = () => false,
  }: { orElse?: () => HTMLElement | null; cameBack?: () => boolean } = {},
): HTMLElement | null {
  // As the pane is first drawn, before a field in it takes the focus.
  const [first] = useState(() => pressedNow() ?? orElse?.() ?? null);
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
      if (wentWith(gone, opener)) ({ opener, over } = gone);
      else over = { label: gone.label, opener: gone.opener };
      gone = null;
    }
    return () => {
      const back = opener && !drawn?.contains(opener) ? opener : null;
      const closed = { label: label(), opener: back, drawn, over };
      gone = closed;
      // Once the pane is gone and what it covered shows again.
      queueMicrotask(() => {
        if (gone !== closed) return;
        gone = null;
        if (!focused() && back) giveFocusTo(back);
      });
    };
  }, [pane, first]);
  return first;
}

/**
 * The same for a window over the page (Search, Settings), as the ref of what it
 * draws. What is opened from a row of it goes back where the window itself
 * does; `orElse` is that when nothing had the focus, as a key opened it.
 */
export function useLayerFocusBack(
  orElse?: () => HTMLElement | null,
): RefCallback<HTMLElement> {
  const box = useRef<HTMLElement>(null);
  const opener = useFocusBack(box, { orElse });
  return useCallback(
    (layer) => {
      box.current = layer;
      if (layer && opener) before.set(layer, opener);
    },
    [opener],
  );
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
  const [first] = useState(() => (opened ? openedFrom() : null));
  const take = useEffectEvent(() => {
    const drawn = pane.current;
    if (!drawn || !first || lastInputWasPointer() || keeps(first)) return;
    if (drawn.contains(document.activeElement)) return;
    before.set(drawn, first);
    drawn.focus({ preventScroll: true });
  });
  useLayoutEffect(() => take(), []);
}

/** The controls of `box` that say `words`, in the page's order. */
const saying = (box: HTMLElement, words: string | null) =>
  [...box.querySelectorAll<HTMLElement>("a[href], button")].filter(
    (control) => wordsOf(control) === words,
  );

/** The controls of `box` recorded as the same press, in the page's order. */
const pressedAs = (box: HTMLElement, name: string | null) =>
  name === null
    ? []
    : [
        ...box.querySelectorAll<HTMLElement>(
          `[${WEB_PRESS_NAME_ATTRIBUTE}="${CSS.escape(name)}"]`,
        ),
      ];

/** A control, by what it says and by what it is recorded as. */
type Left = {
  words: string | null;
  nth: number;
  press: string | null;
  at: number;
};

/**
 * Keeps which control of `box` had the focus last under `name`, and gives it
 * the focus once `box` is drawn again on the way back. For a window that
 * comes off the screen while a page opened from it shows, and for a page
 * whose form takes its place: what was pressed went with it, and is drawn
 * afresh. It is found by its words, and its place among others that say the
 * same (two lines of a log); or, where a save changed its words (a nickname),
 * by its place among its own sort.
 *
 * `name` says what the window shows, so a page in it gets its own back too.
 */
export function useFocusOnReturn(
  box: HTMLElement | null,
  name: string,
  cameBack: () => boolean,
): void {
  const { read, write } = useKeptMemory();
  useLayoutEffect(() => {
    if (!box) return;
    const key = `focus:${name}`;
    const left = read<Left>(key);
    const at = document.activeElement;
    if (left && cameBack() && (at === box || !box.contains(at))) {
      const control =
        saying(box, left.words)[left.nth] ??
        pressedAs(box, left.press)[left.at];
      control?.focus({ preventScroll: true });
    }
    const keep = ({ target }: FocusEvent) => {
      const control = staying(target as HTMLElement, box);
      const words = control && wordsOf(control);
      const nth = control ? saying(box, words).indexOf(control) : -1;
      if (!control || nth === -1) return;
      const press = control.getAttribute(WEB_PRESS_NAME_ATTRIBUTE);
      const at = pressedAs(box, press).indexOf(control);
      write(key, { words, nth, press, at } satisfies Left);
    };
    box.addEventListener("focusin", keep);
    return () => box.removeEventListener("focusin", keep);
  }, [box, name, cameBack, read, write]);
}
