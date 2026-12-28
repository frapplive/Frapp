import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { SwatchLook } from "./swatch.look";
import { swatchPicks, type SwatchProps } from "./swatch.model";

const uiClass = webLook<SwatchLook>("swatch");
/** The pointer is over the press it is in, which is the `group`. */
const POINTED_CLASS = "fr:transition-colors fr:group-hover:border-line-strong";

/** One color to pick. Its press names it, and is round for the focus ring. */
export function Swatch(props: SwatchProps) {
  const { hex, picked, as } = props;
  const { frame, paint, check } = swatchPicks(props, false);
  const color = { backgroundColor: hex };
  return (
    <span
      aria-hidden="true"
      className={uiClass(
        "frame",
        frame,
        as === "ringed" && !picked ? POINTED_CLASS : "",
      )}
      style={as === "whole" ? color : undefined}
    >
      {as === "whole" ? null : (
        <span className={uiClass("paint", paint)} style={color}>
          {check ? (
            <span className={uiClass("check", check)}>
              <Symbol name="check" size="small" />
            </span>
          ) : null}
        </span>
      )}
    </span>
  );
}
