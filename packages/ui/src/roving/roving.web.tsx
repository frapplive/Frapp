import type { KeyboardEvent } from "react";

/**
 * Where a key moves the focus in a set of choices that is one Tab stop (a
 * radio group, a tab list), as WAI-ARIA's radio group moves it: the arrows
 * step to the next or the previous one and go round the ends, Home and End
 * go to the first and the last. `at` is where the focus is now, or -1 when
 * it is on none, so forward starts at the first and back at the last.
 *
 * `undefined` for any other key, and for one held with a modifier: that is
 * the browser's (Alt and Left is Back). The caller moves the focus, and
 * picks too where an arrow is a pick.
 */
export function rovingTarget<T>(
  event: KeyboardEvent,
  items: readonly T[],
  at: number,
): T | undefined {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    return undefined;
  }
  if (items.length === 0) return undefined;
  if (event.key === "Home") return items[0];
  if (event.key === "End") return items[items.length - 1];
  const step =
    event.key === "ArrowRight" || event.key === "ArrowDown"
      ? 1
      : event.key === "ArrowLeft" || event.key === "ArrowUp"
        ? -1
        : 0;
  if (step === 0) return undefined;
  if (at === -1) return items[step === 1 ? 0 : items.length - 1];
  return items[(at + step + items.length) % items.length];
}

/**
 * An arrow key, Home or End in a radio group moves the focus between its
 * radios. The `data-value` of the one it moved to, or nothing for another key.
 */
export function movedToRadio(
  event: KeyboardEvent<HTMLElement>,
): string | undefined {
  const radios = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
      '[role="radio"]:not(:disabled)',
    ),
  ];
  const at = radios.findIndex((radio) => radio === document.activeElement);
  if (at === -1) return undefined;
  const next = rovingTarget(event, radios, at);
  if (!next) return undefined;
  event.preventDefault();
  next.focus();
  return next.dataset.value;
}
