import { webLook } from "../look/web";
import type { SpinnerLook } from "./spinner.look";
import { SPINNER } from "./spinner.model";

const uiClass = webLook<SpinnerLook>("spinner");
const TURNS_CLASS = "fr:shrink-0 fr:animate-spin fr:motion-reduce:animate-none";

/**
 * A thing on its way, at the end of its own row: a file going up. The row has
 * room for it already, so nothing moves when it comes or goes, and the row
 * says what is happening.
 */
export function Spinner() {
  return (
    <svg
      aria-hidden="true"
      viewBox={SPINNER.view}
      className={uiClass("frame", {}, TURNS_CLASS)}
    >
      <circle {...SPINNER.circle} className={uiClass("track")} />
      <circle
        {...SPINNER.circle}
        {...SPINNER.turning}
        className={uiClass("turning")}
      />
    </svg>
  );
}
