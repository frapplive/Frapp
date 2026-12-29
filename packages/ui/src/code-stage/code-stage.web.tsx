import { webLook } from "../look/web";
import { ScanCode } from "../scan-code/scan-code.web";
import type { CodeStageLook } from "./code-stage.look";
import type { CodeStageProps } from "./code-stage.model";

const uiClass = webLook<CodeStageLook>("code-stage");

/** As big as the window lets a code be with its words still on it. */
const ACROSS = { width: "min(100%, 85dvh)" };

/**
 * A code with the whole window to itself: its words over it,
 * or beside it where the window is wide enough to turn round on a table.
 */
export function CodeStage({
  name,
  line,
  code,
  foot,
  close,
  children,
}: CodeStageProps) {
  return (
    <div
      className={uiClass(
        "frame",
        {},
        "fr:overflow-y-auto fr:rail:grid fr:rail:grid-cols-2 fr:rail:content-center fr:rail:gap-x-14 fr:rail:px-14 fr:narrow:grid-cols-5 fr:narrow:gap-x-8",
      )}
    >
      <div
        className={uiClass(
          "words",
          {},
          "fr:rail:self-end fr:narrow:col-span-2",
        )}
      >
        <p
          className={uiClass(
            "name",
            {},
            "fr:rail:text-left fr:rail:text-display fr:rail:font-semibold",
          )}
        >
          {name}
        </p>
        <p
          className={uiClass(
            "line",
            {},
            "fr:text-balance fr:rail:text-left fr:rail:text-display-stage fr:rail:font-bold",
          )}
        >
          {line}
        </p>
      </div>
      {code ? (
        <div
          data-viewer-hold
          style={ACROSS}
          className={uiClass(
            "code",
            {},
            "fr:rail:col-start-2 fr:rail:row-span-2 fr:rail:row-start-1 fr:rail:justify-self-end fr:narrow:col-start-3 fr:narrow:col-span-3",
          )}
        >
          <ScanCode {...code} />
        </div>
      ) : null}
      {foot ? (
        <p
          data-viewer-hold
          className={uiClass(
            "link",
            {},
            "fr:break-all fr:select-text fr:rail:self-start fr:rail:text-left fr:rail:text-display-small fr:rail:font-semibold fr:narrow:col-span-2",
          )}
        >
          {foot}
        </p>
      ) : null}
      {children}
      {close}
    </div>
  );
}
