import { wide } from "../look/share";
import { webLook } from "../look/web";
import type { TallyLook } from "./tally.look";
import type { TallyProps, TallyTileProps } from "./tally.model";

const uiClass = webLook<TallyLook>("tally");
const WORDS_CLASS = "fr:max-w-full fr:break-words";

/** Your number, and what stands beside it. */
export function Tally({ color, figure, unit, name, line, spoken }: TallyProps) {
  return (
    <div role="group" aria-label={spoken} className={uiClass("frame")}>
      <span aria-hidden="true" className={uiClass("stub", { color })}>
        <span className={uiClass("figure", {}, "fr:tabular-nums")}>
          {figure}
        </span>
        <span className={uiClass("unit")}>{unit}</span>
      </span>
      <span
        aria-hidden="true"
        className={uiClass("rest", { color }, "fr:min-w-0")}
      >
        <span className={uiClass("name", {}, WORDS_CLASS)}>{name}</span>
        {line ? (
          <span className={uiClass("line", {}, WORDS_CLASS)}>{line}</span>
        ) : null}
      </span>
    </div>
  );
}

/** One of two numbers side by side. */
export function TallyTile({
  color,
  figure,
  says,
  share,
  spoken,
}: TallyTileProps) {
  return (
    <div
      role="group"
      aria-label={spoken}
      className={uiClass("tile", {}, "fr:min-w-0")}
    >
      <span aria-hidden="true" className={uiClass("top", { color })}>
        <span className={uiClass("count", {}, "fr:tabular-nums")}>
          {figure}
        </span>
      </span>
      <span aria-hidden="true" className={uiClass("under", { color })}>
        <span className={uiClass("says", {}, WORDS_CLASS)}>{says}</span>
        {share == null ? null : (
          <span className={uiClass("bar")}>
            <span
              className={uiClass("done", { color })}
              style={{ width: wide(share) }}
            />
          </span>
        )}
      </span>
    </div>
  );
}
