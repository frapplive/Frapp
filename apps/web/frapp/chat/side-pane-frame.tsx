"use client";

import { useMemo, type ReactNode } from "react";
import {
  PaneFrameContext,
  usePaneFrame,
  type OwnPanePlace,
  type PaneFrame,
} from "../ui/pane-frame";
import { paneEdgeClass } from "../ui/pane";

const nothing = () => undefined;

/**
 * Where a conversation's own pane stands, as the shell says it to a page
 * (`ui/pane-frame.ts`): at its side with an X, or over it with an arrow back
 * to it. So each of these panes draws its ways out as any page does, and
 * knows nothing of where it is.
 */
export function SidePaneFrame({
  place,
  heading,
  back = null,
  quiet = false,
  top = false,
  onClose,
  children,
}: {
  /** `hidden` keeps the pane as it was, under what took its place. */
  place: OwnPanePlace;
  /** What the conversation is called, for the arrow back to it. */
  heading: string;
  /** Back to the pane it took the place of, in place of the conversation. */
  back?: PaneFrame["back"];
  /**
   * At the side of something opened over the conversation: its name, and an
   * expand that gives it and the conversation the page back.
   */
  quiet?: boolean;
  /** It was opened last, so Escape leaves it. */
  top?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const around = usePaneFrame();
  const frame = useMemo<PaneFrame>(
    () =>
      place === "over" && around
        ? {
            ...around,
            aside: quiet,
            back: quiet ? null : (back ?? { to: heading, onBack: onClose }),
            // Over a conversation at the side it closes itself, and leaves the
            // conversation there.
            onClose: quiet || !around.onClose ? around.onClose : onClose,
            resize: quiet
              ? { to: "larger", onResize: around.onClearSide }
              : around.resize,
            top,
            // With room for one it is what an arrow back to here shows. Else
            // that is the conversation, which keeps its own name.
            onNamed: around.room ? nothing : around.onCovered,
          }
        : {
            spot: place === "hidden" ? "hidden" : "side",
            aside: false,
            taken: false,
            room: false,
            back,
            onClose,
            resize: null,
            top,
            cameBack: around?.cameBack ?? (() => false),
            onNamed: nothing,
            onCovered: () => nothing,
            onOwnPane: nothing,
            onClearSide: nothing,
          },
    [place, around, quiet, top, back, heading, onClose],
  );
  return (
    <div className={place === "hidden" ? "fr:hidden" : "fr:contents"}>
      <PaneFrameContext value={frame}>{children}</PaneFrameContext>
    </div>
  );
}

/**
 * The one edge of these panes, and of the conversation's own (#6706, #6769),
 * for what one draws in place of a body: a side pane's own, or `panePad`.
 */
export const useSidePaneEdge = (): string =>
  paneEdgeClass(usePaneFrame()?.spot === "side" ? "side" : "fill");
