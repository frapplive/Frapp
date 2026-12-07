import * as React from "react";

/**
 * Where focus goes when a dialog opened without a Radix `DialogTrigger`
 * closes. Radix's modal content focuses its trigger on close; a controlled
 * dialog has none, so left alone focus drops to `<body>` and a keyboard user
 * restarts at the top of the page (#5595).
 *
 * In order: the element that opened it, when it is still on the page and
 * usable; a dialog or docked panel still open under this one; the shell's
 * main landmark.
 */
export function focusOpenerOrFallback(opener: Element | null) {
  const usable = usableOpener(opener);
  if (usable) {
    usable.focus({ preventScroll: true });
    return;
  }
  // A dialog still open under this one (the Terms prompt, a detail sheet,
  // a docked panel): focus goes back into it, because the page's landmark
  // sits behind it, hidden from assistive tech. Found by what is open, not by
  // the opener's ancestors, since the opener may be gone. The closing dialog
  // has already left the document (FocusScope calls `onCloseAutoFocus` after
  // unmount), so it can't match; the last open one is the topmost.
  //
  // A docked panel (`panel.tsx`) counts: it is no dialog, but it is where the
  // dialog came from, and it sits in the page, before every portalled dialog
  // in document order, so one stacked over it still wins.
  const stillOpen = document.querySelectorAll<HTMLElement>(
    '[data-docked-panel], [role="dialog"][data-state="open"]',
  );
  const under = stillOpen[stillOpen.length - 1];
  if (under) {
    under.focus({ preventScroll: true });
    return;
  }
  // The shell's own landmark, which the "Skip to main content" link already
  // targets. `tabindex="-1"` is the standard skip-link pattern: a landmark is
  // not focusable on its own.
  const main = document.getElementById("main-content");
  if (main) {
    main.setAttribute("tabindex", "-1");
    main.focus({ preventScroll: true });
  }
}

function usableOpener(opener: Element | null): HTMLElement | null {
  if (!(opener instanceof HTMLElement)) return null;
  // `document.activeElement` is `<body>` when nothing holds focus, and
  // `<body>` passes every check below — WebKit does not focus a button on
  // mouse-down, so treating it as usable reproduces exactly the drop to
  // `<body>` this exists to prevent.
  if (opener === document.body) return null;
  if (
    !opener.isConnected ||
    opener.hasAttribute("disabled") ||
    opener.getAttribute("aria-disabled") === "true"
  ) {
    return null;
  }
  return opener;
}

/**
 * For a controlled Radix `Dialog` with no `DialogTrigger`: remembers what
 * opened it (`openerOf`, which knows Safari and menus), and returns an
 * `onCloseAutoFocus` that hands focus back there. Call it after any handler
 * that may place focus itself (the subscription gate's): a prevented event is
 * left alone.
 */
export function useOpenerFocus(open: boolean): (event: Event) => void {
  useOpenerTracking(true);
  const openerRef = React.useRef<Element | null>(null);
  // A layout effect runs before Radix's FocusScope (a passive effect) moves
  // focus into the dialog, so `activeElement` is still the opener here.
  React.useLayoutEffect(() => {
    if (open) openerRef.current = openerOf();
  }, [open]);
  return React.useCallback((event: Event) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    const opener = openerRef.current;
    openerRef.current = null;
    focusOpenerOrFallback(opener);
  }, []);
}

/**
 * The control last pressed, and when. Safari doesn't focus a clicked button,
 * so at the moment a docked panel or dialog opens `activeElement` is `<body>` (or
 * wherever focus was before), not the button that opened it; this is how the
 * panel still finds its opener to hand focus back to.
 *
 * A press on a menu item records the menu's trigger instead (Radix names the
 * menu by it, `aria-labelledby`): the item is gone once the menu closes, so
 * the button that opened the menu is where focus goes back, as it would after
 * any other choice from that menu. Enter and Space on a focused item count as
 * a press too, since a keyboard choice also unmounts it.
 */
let lastPressed: { control: HTMLElement; at: number } | null = null;
let pressListeners = 0;
function recordPress(target: EventTarget | null) {
  if (!(target instanceof Element)) return;
  let control = target.closest<HTMLElement>(
    'button, a[href], [role="button"], [role="menuitem"]',
  );
  const menu = control?.closest('[role="menu"]');
  const triggerId = menu?.getAttribute("aria-labelledby");
  if (triggerId) control = document.getElementById(triggerId) ?? control;
  lastPressed = control ? { control, at: Date.now() } : null;
}
function onPress(event: PointerEvent) {
  recordPress(event.target);
}
function onKeyPress(event: KeyboardEvent) {
  if (event.key !== "Enter" && event.key !== " ") return;
  if (!(event.target instanceof Element)) return;
  // Only a menu item: a focused button already is `activeElement`.
  if (!event.target.closest('[role="menu"]')) return;
  recordPress(event.target);
}
/** Records presses while a docked `Panel` or an opener-focused dialog is on the page. */
export function useOpenerTracking(enabled: boolean) {
  React.useEffect(() => {
    if (!enabled) return;
    if (pressListeners++ === 0) {
      document.addEventListener("pointerdown", onPress, true);
      document.addEventListener("keydown", onKeyPress, true);
    }
    return () => {
      if (--pressListeners === 0) {
        document.removeEventListener("pointerdown", onPress, true);
        document.removeEventListener("keydown", onKeyPress, true);
        lastPressed = null;
      }
    };
  }, [enabled]);
}
/** How recent a press must be to count as what opened the panel. */
const OPENER_WINDOW_MS = 1000;

/**
 * What opened a panel or dialog that is opening now: the control pressed for
 * it in the last second, or, from the keyboard, the element that has focus.
 * `box` is the panel itself, whose own controls never count.
 */
export function openerOf(box?: HTMLElement | null): HTMLElement | null {
  const pressed = lastPressed;
  const active = document.activeElement;
  // A press inside a popover that closes as the panel opens (a name's
  // popout, whose View profile opens the profile): the popover hands focus
  // to what it belongs to before it goes, and that is where focus returns,
  // since the pressed button leaves with the popover.
  const popover = pressed?.control.closest(
    "[data-radix-popper-content-wrapper]",
  );
  if (
    popover &&
    active instanceof HTMLElement &&
    active !== document.body &&
    !popover.contains(active) &&
    !box?.contains(active)
  ) {
    return active;
  }
  if (
    pressed &&
    Date.now() - pressed.at < OPENER_WINDOW_MS &&
    pressed.control.isConnected &&
    !box?.contains(pressed.control)
  ) {
    return pressed.control;
  }
  return active instanceof HTMLElement && active !== document.body
    ? active
    : null;
}
