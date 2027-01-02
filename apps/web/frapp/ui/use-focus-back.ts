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
export function focused(): HTMLElement | null {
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
 * What opened the panes left lately, by what each showed, for one drawn afresh
 * on the way back. A few, as one holds the page it is on in memory.
 */
const openers = new Map<string, HTMLElement>();
const OPENERS_KEPT = 24;

function keepOpener(name: string, opener: HTMLElement | null): void {
  openers.delete(name);
  if (!opener) return;
  openers.set(name, opener);
  const [oldest] = openers.keys();
  if (openers.size > OPENERS_KEPT) openers.delete(oldest!);
}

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
 *
 * `name` says what the pane shows (`useFocusOnReturn`), so that one drawn
 * afresh still gives the focus back to what opened it the first time.
 */
export function useFocusBack(
  pane: RefObject<HTMLElement | null>,
  {
    name = null,
    orElse,
    cameBack = () => false,
  }: {
    name?: string | null;
    orElse?: () => HTMLElement | null;
    cameBack?: () => boolean;
  } = {},
): RefObject<HTMLElement | null> {
  // As the pane is first drawn, before a field in it takes the focus.
  const [first] = useState(() => pressedNow() ?? orElse?.() ?? null);
  const opened = useRef(first);
  const isBack = useEffectEvent(cameBack);
  const openedBefore = useEffectEvent(() =>
    name === null ? null : (openers.get(name) ?? null),
  );
  const keep = useEffectEvent((opener: HTMLElement | null) => {
    if (name !== null) keepOpener(name, opener);
  });
  useLayoutEffect(() => {
    const drawn = pane.current;
    const label = () => drawn?.getAttribute("aria-label") ?? null;
    let opener = first;
    let over: Opened | null = null;
    // Most pages have no label, and say what they show by `name`.
    if (gone?.over?.label && gone.over.label === label()) {
      opener = gone.over.opener;
    } else if (isBack() && (!opener?.isConnected || opener === gone?.opener)) {
      // What was pressed went with the one that closed, or opened that one,
      // which gives it the focus. This one was opened before.
      opener = openedBefore() ?? (gone ? null : opener);
    } else if (gone) {
      if (wentWith(gone, opener)) ({ opener, over } = gone);
      else over = { label: gone.label, opener: gone.opener };
      gone = null;
    }
    opened.current = opener;
    return () => {
      const back = opener && !drawn?.contains(opener) ? opener : null;
      keep(back);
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
  return opened;
}

/**
 * The same for a window over the page (Search, Settings), as the ref of what it
 * draws. What is opened from a row of it goes back where the window itself
 * does; `orElse` is that when nothing had the focus, as a key opened it.
 */
export function useLayerFocusBack(
  how?: Parameters<typeof useFocusBack>[1],
): RefCallback<HTMLElement> {
  const box = useRef<HTMLElement>(null);
  const opened = useFocusBack(box, how);
  return useCallback(
    (layer) => {
      box.current = layer;
      if (layer && opened.current) before.set(layer, opened.current);
    },
    [opened],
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
 * `name` says what the window shows, so a page in it gets its own back too;
 * `null` keeps nothing.
 */
export function useFocusOnReturn(
  at: HTMLElement | RefObject<HTMLElement | null> | null,
  name: string | null,
  cameBack: () => boolean,
): void {
  const { read, write } = useKeptMemory();
  const isBack = useEffectEvent(cameBack);
  useLayoutEffect(() => {
    const box = at && "current" in at ? at.current : at;
    if (!box || name === null) return;
    const key = `focus:${name}`;
    const left = read<Left>(key);
    const active = document.activeElement;
    if (left && isBack() && (active === box || !box.contains(active))) {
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
  }, [at, name, read, write]);
}
