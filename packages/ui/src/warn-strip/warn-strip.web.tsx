import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { WarnStripLook } from "./warn-strip.look";
import type { WarnStripProps } from "./warn-strip.model";

const uiClass = webLook<WarnStripLook>("warn-strip");

/** A strip on top of a page that says what waits, with what answers it. */
export function WarnStrip({ symbol, lead, action }: WarnStripProps) {
  return (
    <div className={uiClass("frame", {}, "fr:flex-wrap")}>
      {/* Narrower than a board's column, the button drops under the words. */}
      <div className={uiClass("says", {}, "fr:min-w-board-column")}>
        <span className={uiClass("symbol")}>
          <Symbol name={symbol} size="regular" />
        </span>
        <p className={uiClass("lead")}>{lead}</p>
      </div>
      {action ? <span className="fr:ml-auto">{action}</span> : null}
    </div>
  );
}
