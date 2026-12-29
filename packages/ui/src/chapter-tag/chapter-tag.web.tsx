import { webLook } from "../look/web";
import type { ChapterTagLook } from "./chapter-tag.look";
import { chapterTagDrawn, type ChapterTagProps } from "./chapter-tag.model";

export type { ChapterTagProps };

const uiClass = webLook<ChapterTagLook>("chapter-tag");

/** The chapter someone speaks for, and what they do there. */
export function ChapterTag(props: ChapterTagProps) {
  const { letters, stub, near, picks, spoken } = chapterTagDrawn(props);
  return (
    <span className={uiClass("frame")} style={{ backgroundColor: near }}>
      <span className="fr:sr-only">{spoken}</span>
      <span
        aria-hidden="true"
        className={uiClass("stub")}
        style={{ backgroundColor: stub }}
      >
        <span className={uiClass("letters", picks, "fr:truncate")}>
          {letters}
        </span>
      </span>
      {props.role ? (
        <span aria-hidden="true" className={uiClass("rest")}>
          <span className={uiClass("role", {}, "fr:truncate")}>
            {props.role}
          </span>
        </span>
      ) : null}
    </span>
  );
}
