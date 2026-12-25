"use client";

import { useRef } from "react";
import { useMeasured } from "./measured";
import { PipeDrawing, type Pipe } from "./pipes";
import styles from "./piped.module.css";

/**
 * Where a part of a scene is, from the scene's top left corner: an element, or
 * the name of the one marked `data-pipe`. `null` when it isn't showing.
 */
export function placeIn(
  scene: HTMLElement,
  part: Element | string,
): DOMRect | null {
  const el =
    typeof part === "string"
      ? scene.querySelector(`[data-pipe="${part}"]`)
      : part;
  const box = el?.getBoundingClientRect();
  if (!box?.width) return null;
  const { left, top } = scene.getBoundingClientRect();
  return new DOMRect(box.x - left, box.y - top, box.width, box.height);
}

const NO_PIPES: Pipe[] = [];

/** A scene with gold pipes over it, which `measure` works out from where its parts are (see `useMeasured`). */
export function Piped({
  measure,
  className,
  children,
}: {
  measure: (scene: HTMLElement) => Pipe[] | null;
  className?: string;
  children: React.ReactNode;
}) {
  const scene = useRef<HTMLDivElement>(null);
  const pipes = useMeasured(scene, measure, NO_PIPES);
  return (
    <div ref={scene} className={`${styles.piped} ${className ?? ""}`}>
      <PipeDrawing pipes={pipes} />
      {children}
    </div>
  );
}
