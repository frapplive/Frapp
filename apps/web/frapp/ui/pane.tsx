import type { ComponentPropsWithRef } from "react";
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
 * A pane takes the room the window leaves it. `narrow` holds it at the
 * narrowest a pane beside chat gets (576), which is the width every screen
 * must also work at. `list` is the list beside a conversation: Messages'
 * direct conversations (R6DMs). `side` is the one pane a conversation opens
 * beside it: its members or a thread (R6Chat, R6Thread).
 */
export function Pane({
  width = "fill",
  hidden = false,
  className,
  ...props
}: ComponentPropsWithRef<"section"> & {
  width?: keyof typeof PANE_WIDTH_CLASSES;
}) {
  return (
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
      className={cn(
        "fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:gap-5 fr:overflow-y-auto fr:px-pane-pad fr:pt-0.5 fr:pb-6",
        className,
      )}
      {...props}
    />
  );
}
