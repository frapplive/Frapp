"use client";

import { NARROW } from "../building/measured";
import { Piped, placeIn } from "../building/piped";
import { stepped, type Pipe } from "../building/pipes";

/** Where the form's three ticks are on its picture, as shares of its height and width. */
const TICKED = [0.2896, 0.4221, 0.6208];
const TICKS = 0.968;

/** From each tick on the form (`data-pipe="form"`) to what its chapter got (`data-pipe="got"`). */
function measure(scene: HTMLElement): Pipe[] | null {
  const form = placeIn(scene, "form");
  const got = [...scene.querySelectorAll('[data-pipe="got"]')].flatMap(
    (el) => placeIn(scene, el) ?? [],
  );
  if (!form || got.length !== TICKED.length) return null;
  const narrow = window.matchMedia(NARROW).matches;
  const x = form.left + form.width * TICKS;
  return TICKED.map((share, i): Pipe => {
    const y = form.top + form.height * share;
    const card = got[i]!;
    if (narrow) {
      // Down the right side of the screen, and in from there.
      const down = Math.min(scene.offsetWidth - 4, card.right + 42) - i * 11;
      const end = [card.right, card.top + card.height / 2] as const;
      return {
        path: `M${x} ${y}H${down - 9}Q${down} ${y} ${down} ${y + 9}V${end[1] - 9}Q${down} ${end[1]} ${down - 9} ${end[1]}H${end[0]}`,
        ends: [[x, y], end],
      };
    }
    if (i === 0) {
      // The first is beside the form, so its pipe comes in from the side.
      const end = [card.left, card.bottom - 26] as const;
      const across = Math.max(end[0] - 28, (x + end[0]) / 2);
      return {
        path: stepped([x, y], across, end, 10),
        ends: [[x, y], end],
      };
    }
    const end = [card.left + card.width / 2, card.bottom] as const;
    return {
      path: `M${x} ${y}H${end[0] - 12}Q${end[0]} ${y} ${end[0]} ${y - 12}V${end[1]}`,
      ends: [[x, y], end],
    };
  });
}

export function PickPipes(props: {
  className?: string;
  children: React.ReactNode;
}) {
  return <Piped measure={measure} {...props} />;
}
