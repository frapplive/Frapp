"use client";

import {
  createContext,
  useContext,
  useImperativeHandle,
  useMemo,
  useRef,
  type ComponentPropsWithRef,
} from "react";
import { MainActionPlace } from "@repo/hooks/main-action";
import { PageAddressContext } from "@repo/ui/web/page-move";
import { cn } from "./cn";
import { PaneFrameContext, usePaneFrame } from "./pane-frame";
import { focused, useFocusBack, useFocusOnReturn } from "./use-focus-back";
import { useKeptScroll, useScrollOnReturn } from "./use-kept-scroll";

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

/**
 * A pane's one left edge (#6706, #6769): `panePad`, or `sidePanePad` in a
 * `side` pane, whose rows need the room. Its header, its body and anything
 * a pane draws in place of a body (a list, a skeleton, an error) start on
 * it, so the title and what is under it share one x.
 */
const PANE_EDGE_CLASSES = {
  fill: "fr:px-pane-pad",
  narrow: "fr:px-pane-pad",
  list: "fr:px-pane-pad",
  side: "fr:px-side-pane-pad",
} as const satisfies Record<PaneWidth, string>;

/** The pane's edge as padding on both sides, for a pane of this width. */
export const paneEdgeClass = (width: PaneWidth): string =>
  PANE_EDGE_CLASSES[width];

/** The pane's edge, as padding on both sides, for the pane this is in. */
export function usePaneEdge(): string {
  return PANE_EDGE_CLASSES[usePaneWidth()];
}

/**
 * `width` is left out for a page's own pane: it takes the room of the pane of
 * the shell it is in, a side pane's where it stands at the side. A pane given
 * one is a page's own list, or what it opened beside itself (a thread), and
 * that one's header draws its own ways out, not the page's.
 */
export function Pane({
  width: own,
  hidden = false,
  className,
  ref,
  ...props
}: ComponentPropsWithRef<"section"> & {
  width?: PaneWidth;
}) {
  const box = useRef<HTMLElement>(null);
  useImperativeHandle(ref, () => box.current!, []);
  const frame = usePaneFrame();
  const width = own ?? (frame?.spot === "side" ? "side" : "fill");
  const apart = own !== undefined && own !== "fill";
  const at = useContext(PageAddressContext);
  // A pane the page opened itself has the page's address too.
  const shows =
    frame && at && `${at.pathname}?${at.search} ${props["aria-label"] ?? ""}`;
  useFocusBack(box, { name: shows, cameBack: frame?.cameBack });
  // A form, or a part of the page, takes the page's place, and what it was
  // pressed on is drawn afresh after it. Only the page opened last asks for the
  // focus, and only where nothing else has it.
  useFocusOnReturn(box, apart ? null : shows, () =>
    Boolean(frame?.top && frame.cameBack() && !focused()),
  );
  // Under a pane the page drew over it, it leaves Escape to that one.
  const inside = useMemo(
    () =>
      apart || !frame
        ? null
        : hidden && frame.top
          ? { ...frame, top: false }
          : frame,
    [apart, frame, hidden],
  );
  return (
    // Always, so a pane that goes from beside the page to over it stays the
    // same pane.
    <PaneFrameContext value={inside}>
      <PaneWidthContext value={width}>
        <MainActionPlace>
          <section
            ref={box}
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
        </MainActionPlace>
      </PaneWidthContext>
    </PaneFrameContext>
  );
}

/**
 * A pane's scrolling body: the column under its header, at the pane's edge,
 * with the gap the boards leave between a section and the next.
 *
 * `keep` names the list it holds (`calendar:month`, a folder), so going back
 * to it finds it scrolled where it was (`useKeptScroll`). A place's list
 * always has one; a form or a record leaves it out, and is where it was left
 * only when it is gone back to (`useScrollOnReturn`). `fresh` opens it at its
 * top instead, for a link to what is there.
 */
export function PaneBody({
  className,
  keep,
  fresh = false,
  tight = false,
  ref,
  ...props
}: ComponentPropsWithRef<"div"> & {
  keep?: string;
  fresh?: boolean;
  /**
   * Its rows need the room, in a pane too narrow for its own edge: they take
   * a side pane's, where a header folded tight starts too.
   */
  tight?: boolean;
}) {
  const own = usePaneEdge();
  const edgeClass = tight ? PANE_EDGE_CLASSES.side : own;
  const box = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => box.current!, []);
  useKeptScroll(box, keep, "down", fresh);
  useScrollOnReturn(box, keep === undefined);
  return (
    <div
      ref={box}
      data-scroll-gutter
      className={cn(
        "fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:gap-5 fr:overflow-y-auto fr:pt-0.5 fr:pb-6",
        edgeClass,
        className,
      )}
      {...props}
    />
  );
}
