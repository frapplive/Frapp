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
  // A menu item is gone once its menu closes: the button that opened the
  // menu is where focus goes back (Radix names the menu by it).
  let target = opener;
  if (!target.isConnected) {
    const triggerId = target
      .closest('[role="menu"]')
      ?.getAttribute("aria-labelledby");
    const trigger = triggerId ? document.getElementById(triggerId) : null;
    if (!(trigger instanceof HTMLElement)) return null;
    target = trigger;
  }
  if (
    !target.isConnected ||
    target.hasAttribute("disabled") ||
    target.getAttribute("aria-disabled") === "true"
  ) {
    return null;
  }
  return target;
}

/**
 * For a controlled Radix `Dialog` with no `DialogTrigger`: remembers what had
 * focus as it opened, and returns an `onCloseAutoFocus` that hands focus back
 * there. Spread it after any handler that may place focus itself (the
 * subscription gate's notice): a prevented event is left alone.
 */
export function useOpenerFocus(open: boolean): (event: Event) => void {
  const openerRef = React.useRef<Element | null>(null);
  // A layout effect runs before Radix's FocusScope (a passive effect) moves
  // focus into the dialog, so `activeElement` is still the opener here.
  React.useLayoutEffect(() => {
    if (open) openerRef.current = document.activeElement;
  }, [open]);
  return React.useCallback((event: Event) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    const opener = openerRef.current;
    openerRef.current = null;
    focusOpenerOrFallback(opener);
  }, []);
}
