import type { ReactNode } from "react";
import { webLook } from "../look/web";
import type { BubbleLook } from "./bubble.look";
import { bubblePicks, type BubbleProps } from "./bubble.model";

const uiClass = webLook<BubbleLook>("bubble");
/** 85% of the room there is, 75% where that is wide. */
const MEASURE_CLASS =
  "fr:flex fr:min-w-0 fr:max-w-17/20 fr:@bubble-wide:max-w-3/4";
const FRAME_CLASS = "fr:max-w-bubble fr:shrink";

/**
 * What a message says, in a bubble. The stack it stands in measures itself
 * (`fr:@container`).
 */
export function Bubble({
  children,
  ...props
}: BubbleProps & { children: ReactNode }) {
  return (
    <div className={MEASURE_CLASS}>
      <div
        data-slot={props.own ? "bubble-own" : "bubble-theirs"}
        className={uiClass("frame", bubblePicks(props), FRAME_CLASS)}
      >
        {children}
      </div>
    </div>
  );
}
