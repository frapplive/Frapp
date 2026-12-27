"use client";

import * as RadixPopover from "@radix-ui/react-popover";
import { useMemo, useRef, type KeyboardEvent, type ReactNode } from "react";
import { type SheetCloseHow, SheetRecord } from "@repo/hooks/sheet-record";
import { float } from "@repo/theme/tokens";
import { cn } from "./cn";
import { useFloatLayerClass, useLayerHost } from "@repo/ui/web/layer";
import { OnPlateProvider } from "@repo/ui/web/stands-on";

/**
 * A popover: a small solid panel that floats under the button that opened
 * it, for a quick list or a few settings (the filters, a date's month,
 * Repeats). Solid, with the float shadow, never glass (Paul, 2026-12-01).
 * Its layer is not in the surface: a float opened inside a dialog draws above
 * it (`useFloatLayerClass`).
 *
 * It holds focus while it is open (`frapp-ui.md` rule 7): Tab and Shift+Tab
 * go round its controls and never leave it, and where it has none to Tab to
 * (a short picker's list, a sentence) Tab does nothing. Escape or a click
 * outside closes it. Escape gives focus back to its button, as does a
 * close its owner makes (a `Picker`'s pick); a click outside leaves focus
 * where the click put it, and an anchored popover says where focus goes
 * (`onCloseAutoFocus`). It carries no title and no Cancel.
 * It is not a side card and not a dialog: a record or a form opens its own
 * page or pane.
 */
export const FLOAT_SURFACE_CLASS =
  "fr:rounded-group fr:border fr:border-lift-on-page-edge fr:bg-lift-on-page fr:font-sans fr:text-label fr:text-text fr:shadow-lift-on-page fr:outline-none";

/**
 * A float never runs past the window: it is no taller than the room Radix
 * measures between its trigger and the window's edge (less `float.edge`),
 * and scrolls past that. A popover whose list can give way (the finder)
 * shrinks its list first, so its search and Done stay in view (2026-12-17:
 * a long finder opened above its chip ran off the window's top). Its own
 * scroll stops at its ends rather than carrying on into the page under it.
 */
export const FLOAT_ROOM_CLASS =
  "fr:max-h-float-room fr:overflow-y-auto fr:overscroll-contain";

/** How a floating layer arrives: a short fade, cut for reduced motion. */
export const FLOAT_ENTER_CLASS =
  "fr:transition-opacity fr:duration-micro fr:starting:opacity-hidden fr:motion-reduce:transition-none";

/** What Tab can land on. */
const TAB_STOPS =
  'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** The stops a person can see, in the order Tab visits them. */
function tabStopsIn(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(TAB_STOPS)].filter(
    (node) =>
      node.tabIndex >= 0 &&
      !node.hasAttribute("disabled") &&
      !node.closest("[hidden], [inert], [aria-hidden='true']") &&
      // display:none or visibility:hidden here or above; jsdom has no check.
      node.checkVisibility?.({ visibilityProperty: true }) !== false,
  );
}

/**
 * Keeps Tab inside. When no stop comes after the focus (or before it, for
 * Shift+Tab) it goes round to the first (or the last); anywhere else the
 * browser moves it as usual. A stop that holds the focus, such as a tab
 * list around its tabs, is not one Shift+Tab can go back to, so it doesn't
 * count as before. Radix's own going-round asks only whether the focus is
 * on its first or last stop, which misses focus on the panel itself, a
 * short picker's list, and a tab inside a tab list.
 *
 * A key from a popover opened inside this one (a picker in the filters)
 * reaches this one too, through React's tree; the inner one answers it.
 */
function holdTab(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) {
    return;
  }
  const panel = event.currentTarget;
  const focused = document.activeElement;
  if (
    event.defaultPrevented ||
    !(focused instanceof HTMLElement) ||
    !panel.contains(focused)
  ) {
    return;
  }
  const stops = tabStopsIn(panel);
  const goesRound = event.shiftKey
    ? !stops.some(
        (stop) =>
          !stop.contains(focused) &&
          stop.compareDocumentPosition(focused) &
            Node.DOCUMENT_POSITION_FOLLOWING,
      )
    : !stops.some(
        (stop) =>
          focused.compareDocumentPosition(stop) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      );
  if (!goesRound) return;
  event.preventDefault();
  (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
}

const POPOVER_WIDTH_CLASSES = {
  /** As wide as what is in it. */
  content: "",
  base: "fr:w-popover",
  /** A member's card, opened from their name (`chat/member-popout.tsx`). */
  memberCard: "fr:w-member-card fr:max-w-float-room-across",
} as const;

export function Popover({
  trigger,
  anchor,
  anchorElement,
  open,
  onOpenChange,
  align = "start",
  side = "bottom",
  sideOffset = float.offset,
  alignOffset = 0,
  width = "base",
  padded = true,
  label,
  className,
  onInteractOutside,
  focusPanel = false,
  onCloseAutoFocus,
  onEscapeKeyDown,
  track,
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
  /**
   * What it floats from when that is an element drawn elsewhere: the name
   * or row a member's card opened from. It follows the element as it moves.
   */
  anchorElement?: HTMLElement | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom" | "left" | "right";
  /** How far from what opened it, in px, and how far along it. */
  sideOffset?: number;
  alignOffset?: number;
  width?: keyof typeof POPOVER_WIDTH_CLASSES;
  /** The boards' inset. Off for a panel that is all rows. */
  padded?: boolean;
  /** What the panel is, for a screen reader: "Filters". */
  label?: string;
  className?: string;
  /** A press or focus outside, before it closes: prevent it to stay open. */
  onInteractOutside?: (event: Event) => void;
  /**
   * Opens with the focus on the panel, so the first Tab goes to its first
   * control. For one whose first control would be a wrong start: a close
   * mark, which Enter would press and whose word would show.
   */
  focusPanel?: boolean;
  /**
   * As it closes, before the focus goes back to its button. An anchored
   * popover has no button, so it says where the focus goes instead.
   */
  onCloseAutoFocus?: (event: Event) => void;
  /** Escape, before it closes: a panel that saves as it closes skips it then. */
  onEscapeKeyDown?: (event: globalThis.KeyboardEvent) => void;
  /**
   * The name it is recorded under when it opens and closes (#8313), when
   * its title or label is built at runtime. Fixed wording needs none.
   */
  track?: string;
  children: ReactNode;
}) {
  const host = useLayerHost();
  const layerClass = useFloatLayerClass();
  const closeHowRef = useRef<SheetCloseHow>("app");
  const virtualRef = useMemo(
    () => (anchorElement ? { current: anchorElement } : null),
    [anchorElement],
  );
  return (
    <RadixPopover.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? (
        <RadixPopover.Trigger asChild>{trigger}</RadixPopover.Trigger>
      ) : null}
      {anchor ? (
        <RadixPopover.Anchor asChild>{anchor}</RadixPopover.Anchor>
      ) : null}
      {virtualRef ? <RadixPopover.Anchor virtualRef={virtualRef} /> : null}
      <RadixPopover.Portal container={host}>
        <RadixPopover.Content
          align={align}
          side={side}
          sideOffset={sideOffset}
          alignOffset={alignOffset}
          collisionPadding={float.edge}
          // A popover is not modal, so the list or conversation under it
          // still scrolls. Radix's default lets it ride along with what
          // opened it, off the window once that has scrolled away (Paul,
          // 2026-12-17: a member's card scrolled off the page with its row);
          // "always" holds it inside the window's edge.
          sticky="always"
          aria-label={label}
          onInteractOutside={(event) => {
            onInteractOutside?.(event);
            if (!event.defaultPrevented) closeHowRef.current = "outside";
          }}
          onOpenAutoFocus={(event) => {
            if (!focusPanel) return;
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          onCloseAutoFocus={onCloseAutoFocus}
          onEscapeKeyDown={(event) => {
            onEscapeKeyDown?.(event);
            if (!event.defaultPrevented) closeHowRef.current = "back";
          }}
          onKeyDown={holdTab}
          className={cn(
            FLOAT_SURFACE_CLASS,
            layerClass,
            FLOAT_ENTER_CLASS,
            FLOAT_ROOM_CLASS,
            POPOVER_WIDTH_CLASSES[width],
            padded && "fr:flex fr:flex-col fr:gap-3 fr:px-4 fr:pt-3.5 fr:pb-4",
            className,
          )}
        >
          <SheetRecord
            name={track ?? label ?? "Popover"}
            closeHowRef={closeHowRef}
          />
          <OnPlateProvider value={null}>{children}</OnPlateProvider>
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}
