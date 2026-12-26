import { webLook } from "../look/web";
import type { BoxLook } from "./box.look";
import { DRAWN, type BoxProps } from "./box.model";

const uiClass = webLook<BoxLook>("box");

/** A box to tick. What a tick does is the caller's, whose press lies over it. */
export function TickBox({ state, size, on }: BoxProps) {
  return (
    <span aria-hidden="true" className={uiClass("frame", { size })}>
      <svg viewBox={DRAWN.view} fill="none">
        <path
          d={DRAWN.line}
          strokeWidth={DRAWN.lineWidth}
          strokeLinecap="round"
          strokeDasharray={state === "free" ? DRAWN.dashes : undefined}
          className={uiClass("line", { on })}
        />
        {state === "done" ? (
          <path
            d={DRAWN.tick}
            strokeWidth={DRAWN.tickWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={uiClass("tick", { on })}
          />
        ) : null}
      </svg>
    </span>
  );
}
