import type { ReactNode } from "react";
import { SidePaneFrame } from "@/frapp/chat/side-pane-frame";
import { PaneFrameContext, type PaneFrame } from "@/frapp/ui/pane-frame";

const nothing = () => undefined;
const PAGE: PaneFrame = {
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
  children,
}: {
  heading?: string;
  over?: boolean;
  onClose?: () => void;
  children: ReactNode;
}) {
  return (
    <PaneFrameContext value={{ ...PAGE, room: !over }}>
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
