import {
  DRIVE_STATE_MARK,
  DRIVE_STATUS_WORDS,
} from "@repo/hooks/google-drive-line";
import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { DriveMarkLook } from "./drive-mark.look";
import {
  DRIVE_MARK_BOX,
  type DriveMarkProps,
  ofSymbol,
} from "./drive-mark.model";

const uiClass = webLook<DriveMarkLook>("drive-mark");
const { box, center, radius, gap, strokeWidth, paths } = DRIVE_STATE_MARK;
const REACH = ofSymbol(radius + gap);

/**
 * Cuts the gap round the mark out of the symbol, so what is behind the button
 * shows through it: the pane, a hover's fill or a menu's surface.
 */
const CUT = {
  maskImage: `radial-gradient(${REACH} ${REACH} at ${ofSymbol(center.x)} ${ofSymbol(center.y)}, transparent 97%, currentColor)`,
};
const SIDE = { width: ofSymbol(box), height: ofSymbol(box) };

/** The Drive symbol, with its state on the corner. Its press says it. */
export function DriveMark({ state }: DriveMarkProps) {
  return (
    <span aria-hidden="true" className={uiClass("frame", { state })}>
      <span style={CUT}>
        <Symbol name="drive" size="regular" />
      </span>
      <svg viewBox={DRIVE_MARK_BOX} className={uiClass("mark")} style={SIDE}>
        <circle
          cx={center.x}
          cy={center.y}
          r={radius}
          className={uiClass("disc", { state })}
        />
        <path
          d={paths[state]}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={uiClass("sign")}
        />
      </svg>
    </span>
  );
}

/** The state in words, in the symbol's color, over what a press opens. */
export const DriveStateLine = ({ state }: DriveMarkProps) => (
  <p className={uiClass("line", { state }, "fr:m-0")}>
    {DRIVE_STATUS_WORDS.states[state]}
  </p>
);
