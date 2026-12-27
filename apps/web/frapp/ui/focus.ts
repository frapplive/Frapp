/**
 * The keyboard focus ring every control in the new tree draws: the boards'
 * white ring, clear of the control, only for the keyboard. `focus-visible` is
 * the theme's own, which holds it back after a mouse or a finger
 * (`last-input.ts`). A field typed in never takes it: it draws its line in the
 * chapter's colour, because typing in it is the keyboard's too.
 *
 * `outline-solid` is what draws it: `outline-none` takes the line's style away
 * for the widths too, so a width and a colour alone show nothing.
 */
export const FOCUS_CLASS =
  "fr:outline-none fr:focus-visible:outline-3 fr:focus-visible:outline-offset-2 fr:focus-visible:outline-focus fr:focus-visible:outline-solid";

/**
 * The same ring drawn just inside the edge, for a control that fills a box
 * which cuts off what leaves it: a list that scrolls, a card with corners.
 */
export const FOCUS_INSIDE_CLASS =
  "fr:outline-none fr:focus-visible:outline-3 fr:focus-visible:-outline-offset-3 fr:focus-visible:outline-focus fr:focus-visible:outline-solid";

/**
 * The ring for a control on a card's bright end, just inside its edge and in
 * the ink written there: the white one can't be seen on it.
 */
export const FOCUS_ON_PAPER_CLASS =
  "fr:outline-none fr:focus-visible:outline-3 fr:focus-visible:-outline-offset-3 fr:focus-visible:outline-paper-ink fr:focus-visible:outline-solid";

/** That ring clear of the control, for one with an ink fill of its own. */
export const FOCUS_ON_END_CLASS =
  "fr:outline-none fr:focus-visible:outline-3 fr:focus-visible:outline-offset-2 fr:focus-visible:outline-paper-ink fr:focus-visible:outline-solid";

/**
 * The reach every small control in the new tree takes (#6940): where the
 * pointer is a finger (`pointer: coarse`), a box that draws nothing,
 * centred on the control, takes the press across the touch size (44), so
 * the look doesn't change and a 32 button still answers a thumb. The box is
 * the control's own `::before`, so a press on it is a press on the control.
 * It follows GitHub Primer's coarse-pointer target, and Apple's and
 * Material's minimums (44 and 48).
 *
 * The box centres on the control, so the control is made `relative`, at no
 * weight (`:where`): a control placed `absolute` or `fixed` keeps its place
 * and still anchors the box. Where the pointer is fine the box is there at
 * no size, so a control can give it one of its own (the chip's X takes the
 * smallest control's 32). A control that already draws a `::before` can't
 * take it; Row's stretched target is its `::after` and is a row's height.
 */
export const REACH_CLASS =
  "fr:[:where(&)]:relative fr:before:absolute fr:before:top-1/2 fr:before:left-1/2 fr:before:-translate-1/2 fr:pointer-coarse:before:size-touch";

/**
 * For a control that leaves the page when it is pressed (a pill added or
 * taken away, Add everyone), which would take the keyboard's place with it:
 * the control after it takes the focus, or the one before where it was last.
 */
export function goThenKeepFocus(from: HTMLElement, go: () => void) {
  if (document.activeElement !== from) return go();
  const all = Array.from(
    document.querySelectorAll<HTMLElement>(
      "button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled)",
    ),
  );
  const at = all.indexOf(from);
  const near = [...all.slice(at + 1), ...all.slice(0, at).reverse()];
  go();
  requestAnimationFrame(() => {
    if (from.isConnected || document.activeElement !== document.body) return;
    near.find((control) => control.isConnected)?.focus();
  });
}
