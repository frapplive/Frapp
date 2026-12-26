import { useEffect, useState } from "react";
import { isNarrow } from "../building/measured";
import { scrollDown } from "../building/motion";

/** How much of the wall stays over the card on a phone: all that is written on it. */
const WRITTEN = 178;
/** The least of it, on a phone with little left over its keyboard. */
const LEAST = 96;
/** The empty top of the wall, which goes under the nav. */
const EMPTY = 16;
/** Between the field and the keyboard. */
const AIR = 12;
/** How long after a press, or after the field was left, the card stays where it is. */
const CALM = 250;
/** More than any browser's own bars come and go by, so it's a keyboard. */
const KEYBOARD = 120;

/**
 * Keeps the wall in sight while the field in the card is typed in: the card
 * goes up over the floor until it's right under what is written, and the page
 * scrolls the two of them under the nav, over the keyboard. Gives back how far
 * up the card is. Nothing moves while a finger or a mouse is down, so what is
 * pressed is still there when it comes up.
 */
export function useCardUnderWall(
  card: React.RefObject<HTMLElement | null>,
  wall: React.RefObject<HTMLElement | null>,
): number {
  const [lift, setLift] = useState(0);
  useEffect(() => {
    const box = card.current!;
    const form = box.querySelector("form")!;
    const field = form.querySelector("input")!;
    const nav = document.querySelector("header nav");
    const screen = window.visualViewport;
    const listeners = new AbortController();
    const { signal } = listeners;
    let [up, timer, pressed] = [0, 0, false];
    /** How big the window was when the card was last put in its place, or null when it is back on the floor. */
    let placed: { width: number; height: number } | null = null;

    /** What can be seen of the page, from under the nav to over the keyboard. */
    const inSight = () => {
      const from = screen?.offsetTop ?? 0;
      return {
        top: Math.max(from, nav?.getBoundingClientRect().bottom ?? 0),
        bottom: from + (screen?.height ?? window.innerHeight),
      };
    };
    const put = (to: number) => setLift((up = to));

    const rise = () => {
      const { top, bottom } = inSight();
      const at = wall.current!.getBoundingClientRect();
      const typed =
        form.getBoundingClientRect().bottom -
        box.getBoundingClientRect().top +
        AIR;
      const room = bottom - top + EMPTY - typed;
      const most = isNarrow() ? WRITTEN : at.height;
      const shown = Math.max(LEAST, Math.min(most, room));
      put(Math.max(0, Math.round(at.height - shown)));
      const under = at.top + EMPTY - top;
      const over = at.bottom - up + typed - bottom;
      if (up || under < 0 || over > 0) scrollDown(Math.max(under, over));
    };
    /** Keeps the button the keyboard has gone on to in sight, where it is once the card is down. */
    const follow = () => {
      const on = document.activeElement;
      if (!on || !box.contains(on)) return;
      const bottomOf = (el: Element) => el.getBoundingClientRect().bottom;
      const toGo = bottomOf(wall.current!) - box.getBoundingClientRect().top;
      const lowest = Math.max(bottomOf(form), bottomOf(on)) + toGo;
      const over = lowest + AIR - inSight().bottom;
      if (over > 0) scrollDown(over);
    };
    const settle = () => {
      const width = document.documentElement.clientWidth;
      const height = screen?.height ?? window.innerHeight;
      if (document.activeElement !== field) {
        if (placed) {
          put(0);
          follow();
        }
        placed = null;
      } else if (
        placed?.width !== width ||
        Math.abs(height - placed.height) > KEYBOARD
      ) {
        placed = { width, height };
        rise();
      }
    };
    const soon = () => {
      window.clearTimeout(timer);
      if (!pressed) timer = window.setTimeout(settle, CALM);
    };

    // It may have been pressed before this was listening.
    soon();
    field.addEventListener("focus", soon, { signal });
    field.addEventListener("blur", soon, { signal });
    screen?.addEventListener("resize", soon, { signal });
    // The keyboard can get to a button while the card is still on its way down, and the browser scrolls to where it is then.
    box.addEventListener(
      "transitionend",
      ({ target }) => {
        if (target === box && !up && !pressed) follow();
      },
      { signal },
    );
    window.addEventListener(
      "pointerdown",
      () => {
        pressed = true;
        window.clearTimeout(timer);
      },
      { signal },
    );
    for (const end of ["pointerup", "pointercancel"])
      window.addEventListener(
        end,
        () => {
          pressed = false;
          soon();
        },
        { signal },
      );
    return () => {
      listeners.abort();
      window.clearTimeout(timer);
    };
  }, [card, wall]);
  return lift;
}
