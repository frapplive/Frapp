"use client";

import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { isTextEntry } from "@repo/ui/web/text-entry";

/**
 * Where a page stands in the window and the ways out of it
 * (`spec/ui/web-dashboard/README.md` § What opens where). The shell gives
 * each of its panes one (`shell/screen-panes.tsx`), and the page's own header
 * draws it, so no page decides for itself where its arrow, its X and its
 * expand go. `null` outside the shell, and in a pane a page opens beside its
 * own (a thread, the members of a channel).
 */
export type PaneFrame = {
  /** `hidden`: there is no room for it now, and it is kept as it is. */
  spot: "middle" | "side" | "hidden";
  /**
   * The page something was opened over, now at that one's side: its header
   * draws its name alone, so the two never show two sets of controls.
   */
  aside: boolean;
  /** Something opened from the page stands at its side. */
  taken: boolean;
  /** The window has room for a second pane. */
  room: boolean;
  /** Back to where the member was, named for it. */
  back: { to: string; onBack: () => void } | null;
  /** Only a pane at the side closes. */
  onClose: (() => void) | null;
  resize: { to: "larger" | "smaller"; onResize: () => void } | null;
  /** It was opened last, so Escape does what its header's arrow or X does. */
  top: boolean;
  /** Whether it was come back to, and so is scrolled where it was left. */
  cameBack: () => boolean;
  /**
   * Tells the shell what the page is called, for the arrow of what opens over
   * it. What it returns, if anything, takes the name back.
   */
  onNamed: (name: string) => void | (() => void);
  /** The same for a pane of the page's own that covers it, which is there first. */
  onCovered: (name: string) => () => void;
  /** The page has a pane of its own beside it, which takes the side. */
  onOwnPane: (open: boolean) => void;
  /** Closes what stands at the page's side. */
  onClearSide: () => void;
};

export const PaneFrameContext = createContext<PaneFrame | null>(null);

export function usePaneFrame(): PaneFrame | null {
  return useContext(PaneFrameContext);
}

/**
 * Whether something of the shell's stands over every pane: Settings' window,
 * or Frapp Intelligence where there is no room beside the page. The panes
 * keep their places under it, and nobody sees what is in them.
 */
export const PanesCoveredContext = createContext(false);

/**
 * Where a page's own pane goes: `beside` it with an X, `over` it with an
 * arrow back where there is no room, or `hidden` while something opened from
 * the page stands there.
 */
export type OwnPanePlace = "beside" | "over" | "hidden";

/**
 * Where a page puts a pane of its own that opens beside it: a thread, a
 * conversation's details. It takes the side from whatever is there, so
 * there are never three. `open` names the one that is open, `null` for none,
 * and `under` what shows again once that one closes.
 */
export function useOwnPane(
  open: string | null,
  under: readonly string[] = [],
): OwnPanePlace {
  const frame = usePaneFrame();
  const place: OwnPanePlace =
    !frame || (frame.spot === "middle" && frame.room)
      ? frame?.taken
        ? "hidden"
        : "beside"
      : "over";
  const onOwnPane = frame?.onOwnPane;
  const takesSide = open !== null && place === "beside";
  useLayoutEffect(() => {
    if (!takesSide) return;
    onOwnPane?.(true);
    return () => onOwnPane?.(false);
  }, [takesSide, onOwnPane]);
  // Opened after what is at the side, it takes that one's place. What the page
  // came with was open before, and waits under it: as it was drawn, or as it
  // came back to the middle. So does one that shows again because the one over
  // it has closed (a form that is posted), which nobody pressed for.
  const spot = frame?.spot;
  const was = useRef({ open, under, spot });
  // Clearing goes Back, which lands after this: once is enough.
  const clearing = useRef(false);
  const onOpened = useEffectEvent(() => {
    if (place !== "hidden" || clearing.current) return;
    clearing.current = true;
    frame?.onClearSide();
  });
  useEffect(() => {
    if (place !== "hidden") clearing.current = false;
  }, [place]);
  useEffect(() => {
    const before = was.current;
    was.current = { open, under, spot };
    if (open === null || open === before.open || spot !== before.spot) return;
    if (!before.under.includes(open)) onOpened();
  });
  return place;
}

/**
 * Whether a menu, a dialog or a toast is open over the page: it keeps its
 * keys, so Escape closes it and not the pane.
 */
export function somethingOver(): boolean {
  return (
    document.querySelector(
      '[role="menu"], [role="dialog"], [role="alertdialog"], [role="status"][data-state="open"]',
    ) !== null
  );
}

const wordsIn = (field: HTMLElement): string =>
  field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
    ? field.value
    : (field.textContent ?? "");

/**
 * What a field held before the first change typed in it, for as long as the
 * cursor is there. A value that was saved, kept or filled in by the page
 * before anyone typed isn't in it.
 */
const untyped = new WeakMap<HTMLElement, string>();

function followTyping(): () => void {
  const onType = ({ target }: Event) => {
    if (!isTextEntry(target)) return;
    const field = target as HTMLElement;
    if (!untyped.has(field)) untyped.set(field, wordsIn(field));
  };
  const onLeft = ({ target }: Event) => untyped.delete(target as HTMLElement);
  window.addEventListener("beforeinput", onType, true);
  window.addEventListener("focusout", onLeft, true);
  return () => {
    window.removeEventListener("beforeinput", onType, true);
    window.removeEventListener("focusout", onLeft, true);
  };
}

/** The field a key landed in, where what it holds was changed there since. */
function changedField(target: EventTarget | null): HTMLElement | null {
  if (!isTextEntry(target)) return null;
  const field = target as HTMLElement;
  const was = untyped.get(field);
  return was !== undefined && was !== wordsIn(field) ? field : null;
}

/** On a conversation's message box, which Escape never takes the cursor from. */
export const KEEPS_CURSOR = { "data-keeps-cursor": "" } as const;

/**
 * Escape does what the pane's leftmost way out does, once nothing open over
 * the page has used the key. A field keeps it only when its words were changed
 * since it took the cursor: that Escape takes the cursor out, and the next one
 * leaves, as a form keeps what was typed or asks.
 */
function escapePressed(
  event: KeyboardEvent,
  leave: () => void,
  takeCursor: (field: HTMLElement) => void,
): void {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  if (event.isComposing || somethingOver()) return;
  const field = changedField(event.target);
  if (field?.matches("[data-keeps-cursor]")) return;
  event.preventDefault();
  if (field) takeCursor(field);
  else leave();
}

/** That Escape, pressed anywhere. `null` for a pane Escape leaves alone. */
export function useEscapeOut(leave: (() => void) | null): void {
  const onEscape = useEffectEvent(() => leave?.());
  const leaves = leave !== null;
  useEffect(followTyping, []);
  useEffect(() => {
    if (!leaves) return;
    const onKey = (event: KeyboardEvent) =>
      escapePressed(event, onEscape, (field) => field.blur());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [leaves]);
}

/**
 * That Escape for a panel beside the page (Frapp Intelligence's), as its
 * `onKeyDown`: pressed in the panel it leaves the panel, and anywhere else the
 * page. The panel takes a field's cursor, so the next one is still its own.
 */
export function usePanelEscape(
  leave: () => void,
): (event: ReactKeyboardEvent<HTMLElement>) => void {
  useEffect(followTyping, []);
  return ({ nativeEvent, currentTarget: panel, target }) => {
    // A menu or a dialog drawn elsewhere still bubbles its keys here through
    // React.
    if (!panel.contains(target as Node)) return;
    escapePressed(nativeEvent, leave, () =>
      panel.focus({ preventScroll: true }),
    );
  };
}

/**
 * That Escape for a Radix dialog that holds whole pages (Settings'), spread on
 * its `Content`, and for a `Popover` with a field that saves on its own (the
 * chapter's colors). Radix hears the key on its way down, before the field it
 * was pressed in, so a field typed in holds the dialog open; then the field
 * puts its saved words back, or has none and the dialog takes its cursor.
 */
export function useWindowEscape(): {
  onEscapeKeyDown: (event: KeyboardEvent) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
} {
  useEffect(followTyping, []);
  const held = useRef<KeyboardEvent>(null);
  return {
    onEscapeKeyDown: (event) => {
      if (!event.isComposing && !changedField(event.target)) return;
      event.preventDefault();
      if (!event.isComposing) held.current = event;
    },
    // Only the key it held: a dialog opened over this one has used its own.
    onKeyDown: ({ nativeEvent, currentTarget }) => {
      if (held.current !== nativeEvent) return;
      currentTarget.focus({ preventScroll: true });
    },
  };
}
