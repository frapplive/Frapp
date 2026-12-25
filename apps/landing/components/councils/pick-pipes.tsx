"use client";

import { useRef } from "react";
import { NARROW, useMeasured } from "../building/measured";
import { PipeDrawing, type Pipe } from "../building/pipes";

/** Where the form's three ticks are on its picture, as shares of its height and width. */
const TICKED = [0.2896, 0.4221, 0.6208];
const TICKS = 0.968;

/** From each tick on the form (`data-pipe="form"`) to what its chapter got (`data-pipe="got"`). */
function measure(scene: HTMLElement): Pipe[] | null {
  const form = scene
    .querySelector('[data-pipe="form"]')
    ?.getBoundingClientRect();
  const got = [...scene.querySelectorAll('[data-pipe="got"]')].map((el) =>
    el.getBoundingClientRect(),
  );
  if (!form?.width || got.length !== TICKED.length) return null;
  const { left, top, width } = scene.getBoundingClientRect();
  const narrow = window.matchMedia(NARROW).matches;
  const x = form.left + form.width * TICKS - left;
  return TICKED.map((share, i): Pipe => {
    const y = form.top + form.height * share - top;
    const card = got[i]!;
    if (narrow) {
      // Down the right side of the screen, and in from there.
      const down = Math.min(width - 4, card.right - left + 42) - i * 11;
      const end = [
        card.right - left,
        card.top + card.height / 2 - top,
      ] as const;
      return {
        path: `M${x} ${y}H${down - 9}Q${down} ${y} ${down} ${y + 9}V${end[1] - 9}Q${down} ${end[1]} ${down - 9} ${end[1]}H${end[0]}`,
        ends: [[x, y], end],
      };
    }
    if (i === 0) {
      // The first is beside the form, so its pipe comes in from the side.
      const end = [card.left - left, card.bottom - top - 26] as const;
      const across = Math.max(end[0] - 28, (x + end[0]) / 2);
      const bend = end[1] > y ? 10 : -10;
      return {
        path: `M${x} ${y}H${across - 10}Q${across} ${y} ${across} ${y + bend}V${end[1] - bend}Q${across} ${end[1]} ${across + 10} ${end[1]}H${end[0]}`,
        ends: [[x, y], end],
      };
    }
    const end = [card.left + card.width / 2 - left, card.bottom - top] as const;
    return {
      path: `M${x} ${y}H${end[0] - 12}Q${end[0]} ${y} ${end[0]} ${y - 12}V${end[1]}`,
      ends: [[x, y], end],
    };
  });
}

const NO_PIPES: Pipe[] = [];

export function PickPipes({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const scene = useRef<HTMLDivElement>(null);
  const pipes = useMeasured(scene, measure, NO_PIPES);
  return (
    <div ref={scene} className={className}>
      <PipeDrawing pipes={pipes} />
      {children}
    </div>
  );
}
