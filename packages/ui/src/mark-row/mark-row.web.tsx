import { ChapterMark } from "../chapter-mark/chapter-mark.web";
import { markOf } from "../chapter-mark/chapter-mark.model";
import { webLook } from "../look/web";
import type { MarkRowLook } from "./mark-row.look";
import { marksShown, type MarkRowProps } from "./mark-row.model";

const uiClass = webLook<MarkRowLook>("mark-row");

/** Chapters side by side, their names said to a screen reader. */
export function MarkRow({ chapters, shown, size = "small" }: MarkRowProps) {
  const { marks, more } = marksShown(chapters, shown);
  const picks = { size: size === "wide" ? size : undefined } as const;
  return (
    <span className={uiClass("frame", picks)}>
      <span className="fr:sr-only">
        {chapters.map(({ name }) => name).join(", ")}
      </span>
      {marks.map((chapter, at) => (
        <ChapterMark key={at} {...markOf(chapter)} size={size} />
      ))}
      {more > 0 ? (
        <span aria-hidden="true" className={uiClass("more")}>
          {`+${more}`}
        </span>
      ) : null}
    </span>
  );
}
