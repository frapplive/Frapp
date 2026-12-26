import { webLook } from "../look/web";
import type { TearLook } from "./tear.look";
import { TEAR, type TearProps } from "./tear.model";

const uiClass = webLook<TearLook>("tear");

/**
 * The strip a ticket tears along. What is on either side runs a pixel under it,
 * so no line shows beside it where the ticket stands between two pixels.
 */
export function Tear({ stub, body, size }: TearProps) {
  return (
    <span aria-hidden="true" className={uiClass("frame", { size })}>
      <svg viewBox={TEAR.box} className={uiClass("bite", { size })}>
        <path d={TEAR.stub} className={uiClass("stub", stub)} />
        <path d={TEAR.body} className={uiClass("body", { cut: body })} />
      </svg>
      {/* A pixel under each bite, so no line shows between them. */}
      <span className={uiClass("seam", {}, "fr:-my-px")}>
        <svg className={uiClass("line")}>
          <rect width="50%" height="100%" className={uiClass("stub", stub)} />
          <rect
            x="50%"
            width="50%"
            height="100%"
            className={uiClass("body", { cut: body })}
          />
          <line
            x1="50%"
            x2="50%"
            y2="100%"
            strokeWidth={2}
            strokeDasharray={TEAR.holes}
            className={uiClass("holes")}
          />
        </svg>
      </span>
      <svg viewBox={TEAR.box} className={uiClass("bite", { size })}>
        <path d={TEAR.stubBottom} className={uiClass("stub", stub)} />
        <path d={TEAR.bodyBottom} className={uiClass("body", { cut: body })} />
      </svg>
    </span>
  );
}
