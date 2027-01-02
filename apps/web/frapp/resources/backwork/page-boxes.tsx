"use client";

import { useRef, useState, type PointerEvent } from "react";
import {
  MIN_BOX_SIZE,
  boxFromCorners,
  clampBox,
  type Box,
} from "@repo/redact/geometry";
import { BACKWORK_UPLOAD_WORDS as W } from "@repo/hooks";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { HoverWord } from "@repo/ui/web/hover-word";
import { cn } from "../../ui/cn";
import type { PdfPageSize } from "../../ui/pdf";

type Point = { x: number; y: number };

/** A finger swiped along a name covers a line this tall, in page units. */
const SWIPE_HEIGHT = 16;

const share = (value: number, total: number) => `${(value / total) * 100}%`;
const placeOf = (box: Box, { width, height }: PdfPageSize) => ({
  left: share(box.x, width),
  top: share(box.y, height),
  width: share(box.width, width),
  height: share(box.height, height),
});

/**
 * The names covered on one page: drag across something to cover it, press a
 * box to take it off. A finger covers by swiping sideways, so a page still
 * scrolls up and down under it.
 */
export function PageBoxes({
  size,
  boxes,
  onChange,
}: {
  size: PdfPageSize;
  boxes: readonly Box[];
  onChange: (boxes: Box[]) => void;
}) {
  const start = useRef<Point | null>(null);
  const [drawing, setDrawing] = useState<Box | null>(null);

  const pointOf = (event: PointerEvent<HTMLElement>): Point => {
    const at = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - at.left) / at.width) * size.width,
      y: ((event.clientY - at.top) / at.height) * size.height,
    };
  };
  const boxTo = (event: PointerEvent<HTMLElement>, from: Point): Box => {
    const box = boxFromCorners(from, pointOf(event));
    const short = event.pointerType === "touch" && box.height < SWIPE_HEIGHT;
    return clampBox(
      short
        ? {
            ...box,
            y: box.y - (SWIPE_HEIGHT - box.height) / 2,
            height: SWIPE_HEIGHT,
          }
        : box,
      size.width,
      size.height,
    );
  };
  const stop = () => {
    start.current = null;
    setDrawing(null);
  };

  return (
    <div
      data-testid="page-boxes"
      className="fr:absolute fr:inset-0 fr:cursor-crosshair fr:touch-pan-y fr:select-none"
      onPointerDown={(event) => {
        // A box under the pointer takes its own press.
        if (event.button !== 0 || event.target !== event.currentTarget) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = pointOf(event);
      }}
      onPointerMove={(event) => {
        if (start.current) setDrawing(boxTo(event, start.current));
      }}
      onPointerUp={(event) => {
        const from = start.current;
        if (!from) return;
        stop();
        const box = boxTo(event, from);
        if (box.width >= MIN_BOX_SIZE && box.height >= MIN_BOX_SIZE) {
          onChange([...boxes, box]);
        }
      }}
      onPointerCancel={stop}
    >
      {boxes.map((box, at) => (
        <HoverWord key={at} word={W.uncover}>
          <button
            type="button"
            aria-label={W.uncover}
            style={placeOf(box, size)}
            onClick={() => onChange(boxes.filter((_, other) => other !== at))}
            className={cn(
              "fr:absolute fr:cursor-pointer fr:border-0 fr:bg-redaction fr:p-0",
              FOCUS_CLASS,
            )}
          />
        </HoverWord>
      ))}
      {drawing ? (
        <span
          style={placeOf(drawing, size)}
          className="fr:pointer-events-none fr:absolute fr:bg-redaction fr:outline-2 fr:outline-focus"
        />
      ) : null}
    </div>
  );
}
