"use client";

import { useRef, useState, type PointerEvent } from "react";
import { dragBox, type Box } from "@repo/redact/geometry";
import { BACKWORK_UPLOAD_WORDS as W } from "@repo/hooks";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { HoverWord } from "@repo/ui/web/hover-word";
import { cn } from "../../ui/cn";
import type { PdfPageSize } from "../../ui/pdf";

const share = (value: number, total: number) => `${(value / total) * 100}%`;
const placeOf = (box: Box, { width, height }: PdfPageSize) => ({
  left: share(box.x, width),
  top: share(box.y, height),
  width: share(box.width, width),
  height: share(box.height, height),
});

/** A press that travels less than this, in screen pixels, is still a press. */
const PRESS_SLACK = 4;

/**
 * The names covered on one page: drag across something to cover it, drag a
 * box to move it, press one to take it off. A finger covers by swiping
 * sideways, so a page still scrolls up and down under it.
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
  const start = useRef<{ x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<ReturnType<typeof dragBox>>(null);

  const dragTo = (event: PointerEvent<HTMLElement>) => {
    const page = event.currentTarget.getBoundingClientRect();
    const at = (x: number, y: number) => ({
      x: ((x - page.left) / page.width) * size.width,
      y: ((y - page.top) / page.height) * size.height,
    });
    return dragBox(
      boxes,
      [
        at(start.current!.x, start.current!.y),
        at(event.clientX, event.clientY),
      ],
      size,
      event.pointerType === "touch",
    );
  };
  const stop = () => {
    start.current = null;
    setDrag(null);
  };

  return (
    <div
      data-testid="page-boxes"
      className="fr:absolute fr:inset-0 fr:cursor-crosshair fr:touch-pan-y fr:select-none"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        start.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerMove={(event) => {
        const from = start.current;
        if (!from) return;
        const { currentTarget: page, pointerId, clientX, clientY } = event;
        if (!page.hasPointerCapture(pointerId)) {
          // Until it is a drag, a box under the pointer keeps its press.
          const far = Math.hypot(clientX - from.x, clientY - from.y);
          if (far < PRESS_SLACK) return;
          page.setPointerCapture(pointerId);
        }
        setDrag(dragTo(event));
      }}
      onPointerUp={(event) => {
        const done = drag && dragTo(event);
        stop();
        if (done) onChange([...done.rest, done.box]);
      }}
      onPointerCancel={stop}
    >
      {(drag?.rest ?? boxes).map((box, at) => (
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
      {drag ? (
        <span
          style={placeOf(drag.box, size)}
          className="fr:pointer-events-none fr:absolute fr:bg-redaction fr:outline-2 fr:outline-focus"
        />
      ) : null}
    </div>
  );
}
