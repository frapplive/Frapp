"use client";

import { createContext, useContext, type ComponentPropsWithRef } from "react";
import { cn } from "./cn";

const PANE_WIDTH_CLASSES = {
  fill: "fr:flex-1",
  narrow: "fr:w-pane-narrow fr:shrink-0",
  list: "fr:w-list-pane fr:shrink-0",
  side: "fr:w-side-pane fr:shrink-0",
} as const;

/**
 * A solid floating pane: anything that is read. It floats by the gap around
 * it, its faint edge and its luminance, and casts no shadow.
 *
 * The pane being read takes the room the window leaves it (`fill`). Beside
 * it, `list` and `side` hold a fixed width: `list` is the list beside a
 * conversation, Messages' direct conversations (R6DMs); `side` is the one
 * pane a page opens beside its main pane: a conversation's members or a
 * thread (R6Chat, R6Thread), a member, a sign-up code.
 *
 * `narrow` (576, the narrowest a pane beside chat gets, which every screen
 * must also work at) is never the main pane's width beside a `side` pane:
 * every pane in the row would then be fixed, nothing would take the leftover
 * room, and it would show as an empty band on the right (#7636). Nor is it
 * the width of a pane beside one that fills, which would leave the other
 * only what's over in a narrow window: that pane fills too and stops at
 * `fr:max-w-pane-narrow` (Recruitment's list beside its prospect). It is for
 * a centred sheet and the gallery's beside-chat check.
 */
type PaneWidth = keyof typeof PANE_WIDTH_CLASSES;

/**
 * The width a pane holds, for what is drawn in it: a pane header folds
 * tight only in a pane that fills (#7670), because a `list` or `side` pane
 * is always narrower than that and already drawn for its width.
 */
const PaneWidthContext = createContext<PaneWidth>("fill");

export function usePaneWidth(): PaneWidth {
  return useContext(PaneWidthContext);
}

export function Pane({
  width = "fill",
  hidden = false,
  className,
  ...props
}: ComponentPropsWithRef<"section"> & {
  width?: PaneWidth;
}) {
  return (
    <PaneWidthContext value={width}>
      <section
        hidden={hidden}
        className={cn(
          // A hidden pane stays mounted (a conversation under its thread in a
          // narrow window), so its class must not draw it back as a flex box.
          hidden
            ? "fr:hidden"
            : "fr:flex fr:min-w-0 fr:flex-col fr:overflow-hidden fr:rounded-pane fr:border fr:border-line fr:bg-pane",
          !hidden && PANE_WIDTH_CLASSES[width],
          className,
        )}
        {...props}
      />
    </PaneWidthContext>
  );
}

/**
 * A pane's scrolling body: the column under its header, at the pane's inset,
 * with the gap the boards leave between a section and the next.
 */
export function PaneBody({
  className,
  ...props
}: ComponentPropsWithRef<"div">) {
  return (
    <div
      data-scroll-gutter
      className={cn(
        "fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:gap-5 fr:overflow-y-auto fr:px-pane-pad fr:pt-0.5 fr:pb-6",
        className,
      )}
      {...props}
    />
  );
}
