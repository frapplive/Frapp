"use client";

import * as RadixPopover from "@radix-ui/react-popover";
import type { ReactNode } from "react";
import { cn } from "./cn";
import { useLayerHost } from "./layer-host";

/**
 * A popover: a small solid panel that floats under the button that opened
 * it, for a quick list or a few settings (the filters, a date's month,
 * Repeats). Solid, with the float shadow, never glass (Paul, 2026-12-01).
 *
 * Escape and a click outside close it, and focus goes back to its button. It
 * carries no title and no Cancel (rulebook § 4). It is not a side card and
 * not a dialog: a record or a form opens its own page or pane.
 */
export const FLOAT_SURFACE_CLASS =
  "fr:z-float fr:rounded-group fr:border fr:border-line-strong fr:bg-float fr:font-sans fr:text-label fr:text-text fr:shadow-float fr:outline-none";

/** How a floating layer arrives: a short fade, cut for reduced motion. */
export const FLOAT_ENTER_CLASS =
  "fr:transition-opacity fr:duration-micro fr:starting:opacity-hidden fr:motion-reduce:transition-none";

const POPOVER_WIDTH_CLASSES = {
  /** As wide as what is in it. */
  content: "",
  base: "fr:w-popover",
} as const;

export function Popover({
  trigger,
  anchor,
  open,
  onOpenChange,
  align = "start",
  side = "bottom",
  width = "base",
  padded = true,
  label,
  className,
  onInteractOutside,
  onCloseAutoFocus,
  children,
}: {
  /** The button that opens it. It must take a ref and spread its props. */
  trigger?: ReactNode;
  /**
   * What it floats from when no button of its own opens it: a menu row
   * elsewhere opens it (the composer's plus opens the GIF picker over the
   * field). Takes a ref like `trigger`; give one or the other.
   */
  anchor?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom" | "left" | "right";
  width?: "content" | "base";
  /** The boards' inset. Off for a panel that is all rows. */
  padded?: boolean;
  /** What the panel is, for a screen reader: "Filters". */
  label?: string;
  className?: string;
  /** A press or focus outside, before it closes: prevent it to stay open. */
  onInteractOutside?: (event: Event) => void;
  /**
   * As it closes, before the focus goes back to its button. An anchored
   * popover has no button, so it says where the focus goes instead.
   */
  onCloseAutoFocus?: (event: Event) => void;
  children: ReactNode;
}) {
  const host = useLayerHost();
  return (
    <RadixPopover.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? (
        <RadixPopover.Trigger asChild>{trigger}</RadixPopover.Trigger>
      ) : null}
      {anchor ? (
        <RadixPopover.Anchor asChild>{anchor}</RadixPopover.Anchor>
      ) : null}
      <RadixPopover.Portal container={host}>
        <RadixPopover.Content
          align={align}
          side={side}
          sideOffset={6}
          collisionPadding={12}
          aria-label={label}
          onInteractOutside={onInteractOutside}
          onCloseAutoFocus={onCloseAutoFocus}
          className={cn(
            FLOAT_SURFACE_CLASS,
            FLOAT_ENTER_CLASS,
            POPOVER_WIDTH_CLASSES[width],
            padded && "fr:grid fr:gap-3 fr:px-4 fr:pt-3.5 fr:pb-4",
            className,
          )}
        >
          {children}
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}
