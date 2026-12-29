import { markLetterPlace } from "@repo/hooks/chapter-identity";
import { webLook } from "../look/web";
import type { ChapterMarkLook } from "./chapter-mark.look";
import {
  ACROSS,
  chapterMarkDrawn,
  MARK_BOX,
  type ChapterMarkProps,
} from "./chapter-mark.model";

export { markOf } from "./chapter-mark.model";

const uiClass = webLook<ChapterMarkLook>("chapter-mark");

/** The chapter's mark. The name beside it is what a screen reader says. */
export function ChapterMark({
  className = "",
  ...props
}: ChapterMarkProps & { className?: string }) {
  const { picture, letters, ink, cut, picks } = chapterMarkDrawn(props);
  const place = markLetterPlace(letters, ACROSS);
  return (
    <span
      aria-hidden="true"
      style={cut ? { backgroundColor: cut } : undefined}
      className={uiClass("frame", picks, `fr:select-none ${className}`.trim())}
    >
      {picture ? (
        <img
          src={picture}
          alt=""
          draggable={false}
          className={uiClass("picture", {}, "fr:object-cover")}
        />
      ) : picks.size === "fill" ? (
        <svg viewBox={MARK_BOX} className={uiClass("picture")}>
          <text
            x={place.x}
            y={place.y}
            fontSize={place.size}
            textAnchor="middle"
            style={ink ? { fill: ink } : undefined}
            className={uiClass("shape", picks, "fr:font-bold")}
          >
            {letters}
          </text>
        </svg>
      ) : (
        <span
          style={ink ? { color: ink } : undefined}
          className={uiClass("letters", picks, "fr:whitespace-nowrap")}
        >
          {letters}
        </span>
      )}
    </span>
  );
}
