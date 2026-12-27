import { webLook } from "../look/web";
import type { StatusLook } from "./status.look";
import { STATUS_BOX, STATUSES, type StatusGlyphProps } from "./status.model";

const uiClass = webLook<StatusLook>("status");

/** How something stands. Its word is beside it, or in what it opens. */
export function StatusGlyph({ status, size }: StatusGlyphProps) {
  const { tone, d } = STATUSES[status];
  return (
    <svg
      aria-hidden="true"
      viewBox={STATUS_BOX}
      fill="none"
      className={uiClass("frame", { size }, "fr:shrink-0")}
    >
      <path
        d={d}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={uiClass("line", { tone })}
      />
    </svg>
  );
}
