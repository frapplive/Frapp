import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { HeldLineLook } from "./held-line.look";
import { heldLineDrawn, type HeldLineProps } from "./held-line.model";

export type { HeldLineProps };

const uiClass = webLook<HeldLineLook>("held-line");

/** What stands in the message box where nothing can be written, and why. */
export function HeldLine(props: HeldLineProps) {
  const { why, symbol, words, left, label } = heldLineDrawn(props);
  return (
    <div role="status" aria-label={label} className={uiClass("row", { why })}>
      <Symbol name={symbol} size="small" className="fr:text-text-muted" />
      <span
        className={uiClass(
          "words",
          { why },
          "fr:min-w-0 fr:py-2 fr:break-words",
        )}
      >
        {words}
      </span>
      {left ? (
        <span className={uiClass("left", {}, "fr:tabular-nums")}>{left}</span>
      ) : null}
    </div>
  );
}
