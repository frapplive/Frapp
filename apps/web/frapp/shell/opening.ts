/**
 * Whether the press being handled has started opening another page.
 *
 * An address change while a page is opening calls it off (Next drops the
 * navigation it was waiting for), so what closes itself on a press elsewhere
 * and keeps itself in the address (a member's card, `?member=`) must first ask
 * whether that press is on its way out: a sidebar row then needed a second
 * press (#8669). Next says when a navigation starts, whatever began it
 * (`instrumentation-client.ts`). The shell's own moves are over by the time
 * the rest of the press is handled, so they say so themselves.
 */
let opening: { from: string; to: string } | null = null;
let moved = false;

const forget = () => {
  opening = null;
};

/** Next is opening `href`: `onRouterTransitionStart` calls it, nothing else. */
export function noteOpening(href: string): void {
  const from = window.location.href;
  opening = { from, to: new URL(href, from).href };
  // The next press is another matter, even if this page never opened.
  window.addEventListener("pointerdown", forget, { capture: true, once: true });
}

/** The press being handled has just moved the shell (`page-views.tsx`). */
export function noteMoved(): void {
  moved = true;
  window.setTimeout(() => {
    moved = false;
  });
}

export function isOpeningPage(): boolean {
  return (
    moved ||
    (opening !== null &&
      opening.to !== opening.from &&
      opening.from === window.location.href)
  );
}
