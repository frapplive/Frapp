"use client";

import {
  ART_HEIGHT,
  ART_WIDTH,
  EMPTY_ART,
  type EmptyArtName,
} from "@repo/theme/empty-art";
import { drawArt } from "@repo/theme/drawing";
import { curve, emptyPiece, motion } from "@repo/theme/tokens";
import { useEffect, useId, useMemo, useRef } from "react";
import { Drawing } from "@repo/ui/web/drawing";
import { cn } from "./cn";
import { usePrefersReducedMotion } from "./reduced-motion";

const POP = `cubic-bezier(${curve.pop.join(", ")})`;

/** The pictures whose piece has dropped in since the app was opened. */
const landed = new Set<EmptyArtName>();

/**
 * An empty place's picture (`EMPTY_ART`), as wide as its box. Its missing
 * piece drops in the first time it is seen, then holds still. The + in the
 * piece is drawn only with `plus`, for someone who can add it. The phone's
 * twin: `apps/mobile/frapp/ui/empty-art.tsx`.
 */
export function EmptyArt({
  name,
  plus,
  className,
}: {
  name: EmptyArtName;
  plus: boolean;
  className?: string;
}) {
  const id = useId();
  const piece = useRef<SVGGElement>(null);
  const reduced = usePrefersReducedMotion();
  const drawn = useMemo(() => {
    const art = EMPTY_ART[name];
    return {
      back: drawArt(art.back, `${id}back`, plus),
      piece: art.piece ? drawArt(art.piece, `${id}piece`, plus) : null,
      front: art.front ? drawArt(art.front, `${id}front`, plus) : null,
    };
  }, [id, name, plus]);

  useEffect(() => {
    const node = piece.current;
    if (!node || reduced || landed.has(name)) return;
    if (typeof node.animate !== "function") return;
    const art = EMPTY_ART[name];
    if (!art.piece) return;
    const [x, y] = art.middle;
    const drop = node.animate(
      [
        {
          opacity: 0,
          transform: `translate(${x}px, ${y - emptyPiece.rise}px) scale(${emptyPiece.from}) translate(${-x}px, ${-y}px)`,
        },
        {
          opacity: 1,
          transform: `translate(${x}px, ${y}px) scale(1) translate(${-x}px, ${-y}px)`,
        },
      ],
      {
        delay: emptyPiece.wait,
        duration: motion.signature.duration,
        easing: POP,
        fill: "backwards",
      },
    );
    drop.onfinish = () => landed.add(name);
    return () => drop.cancel();
  }, [name, reduced]);

  return (
    <svg
      viewBox={`0 0 ${ART_WIDTH} ${ART_HEIGHT}`}
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn("fr:block fr:h-auto fr:max-w-full", className)}
    >
      <Drawing art={drawn.back} />
      {drawn.piece ? (
        <g ref={piece}>
          <Drawing art={drawn.piece} />
        </g>
      ) : null}
      {drawn.front ? <Drawing art={drawn.front} /> : null}
    </svg>
  );
}
