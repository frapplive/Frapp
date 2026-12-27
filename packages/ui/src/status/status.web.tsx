import { webLook } from "../look/web";
import { SYMBOL_BOX } from "../symbol/symbol.model";
import type { StatusLook } from "./status.look";
import { type StatusGlyphProps, statusOf } from "./status.model";

const uiClass = webLook<StatusLook>("status");

/** How something stands. Its word is beside it, or in what it opens. */
export function StatusGlyph({ status, size }: StatusGlyphProps) {
  const { tone, line } = statusOf(status);
  return (
    <svg
      aria-hidden="true"
      viewBox={SYMBOL_BOX}
      fill="none"
      className={uiClass("frame", { size }, "fr:shrink-0")}
    >
      <path
        d={line.d}
        strokeWidth={line.strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={uiClass("line", { tone })}
      />
    </svg>
  );
}
