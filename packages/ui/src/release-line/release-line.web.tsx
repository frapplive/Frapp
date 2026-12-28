import { webLook } from "../look/web";
import type { ReleaseLineLook } from "./release-line.look";
import {
  FRESH,
  releaseLineDrawn,
  type ReleaseLineProps,
} from "./release-line.model";

const uiClass = webLook<ReleaseLineLook>("release-line");
const RULED_CLASS = "fr:border-t fr:border-line fr:first:border-t-0";

/** One change in What's new, in a list. */
export function ReleaseLine(props: ReleaseLineProps) {
  const { change, fresh, grouped } = props;
  const { where, on, ink } = releaseLineDrawn(props);
  return (
    <div
      role="listitem"
      className={uiClass("frame", { on }, grouped ? RULED_CLASS : "")}
    >
      <p className={uiClass("place")}>{where}</p>
      <p className={uiClass("says", { ink })}>
        {fresh ? <span className="fr:sr-only">{FRESH}</span> : null}
        {change.line}
      </p>
    </div>
  );
}
