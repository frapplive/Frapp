"use client";

import { HouseLink } from "@repo/house-scene/link";
import type { HouseView } from "@repo/house-scene/view";
import { useEffect, useRef, useState } from "react";
import styles from "./live-house.module.css";
import { runHouse, type Placing } from "./run-house";

/**
 * The house people sign in to the app at, drawn live. It is a picture behind
 * the words: a page it can't be drawn on has everything else.
 */
export function LiveHouse({
  className,
  view,
  placed,
  glances = false,
  onUp,
}: {
  className?: string;
  /** What it shows. It moves there by itself from what it showed before. */
  view: HouseView;
  /** Read again whenever the canvas, or anything beside it, changes size. It has to be the same function on every render. */
  placed: Placing;
  /** Whether it turns a little after the mouse. */
  glances?: boolean;
  /** Told when its first picture is up, and if it is gone again. The same function on every render, too. */
  onUp?: (up: boolean) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [link] = useState(() => new HouseLink());
  const [up, setUp] = useState(false);
  useEffect(() => link.show(view), [link, view]);
  useEffect(
    () =>
      runHouse(canvas.current!, link, {
        placed,
        glances,
        onUp(isUp) {
          setUp(isUp);
          onUp?.(isUp);
        },
      }),
    [link, placed, glances, onUp],
  );
  return (
    <canvas
      ref={canvas}
      className={[styles.house, className].filter(Boolean).join(" ")}
      data-up={up || undefined}
      aria-hidden="true"
    />
  );
}
