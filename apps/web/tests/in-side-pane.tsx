import type { ReactNode } from "react";
import { SidePaneFrame } from "@/frapp/chat/side-pane-frame";
import { PaneFrameContext, type PaneFrame } from "@/frapp/ui/pane-frame";

const nothing = () => undefined;
/** A place alone in the window. */
export const PAGE: PaneFrame = {
  spot: "middle",
  aside: false,
  taken: false,
  room: false,
  back: null,
  onClose: null,
  resize: null,
  top: false,
  cameBack: () => false,
  onNamed: nothing,
  onCovered: () => nothing,
  onOwnPane: nothing,
  onClearSide: nothing,
};

/**
 * One of a conversation's own panes, drawn as its conversation draws it: at
 * its side with an X, or `over` it with an arrow back where there is no room
 * for both. `onClose` is what either does.
 */
export function InSidePane({
  heading = "# Brothers",
  over = false,
  onClose = nothing,
  cameBack = false,
  children,
}: {
  heading?: string;
  over?: boolean;
  onClose?: () => void;
  /** Its conversation was come back to. */
  cameBack?: boolean;
  children: ReactNode;
}) {
  return (
    <PaneFrameContext
      value={{ ...PAGE, room: !over, cameBack: () => cameBack }}
    >
      <SidePaneFrame
        place={over ? "over" : "beside"}
        heading={heading}
        onClose={onClose}
        top
      >
        {children}
      </SidePaneFrame>
    </PaneFrameContext>
  );
}
