import { TickBox } from "../box/box.web";
import { webLook } from "../look/web";
import type { NoteLook } from "./note.look";
import { notePicks, type NoteProps } from "./note.model";

const uiClass = webLook<NoteLook>("note");
const CLAMP_CLASS = {
  2: "fr:line-clamp-2",
  3: "fr:line-clamp-3",
  4: "fr:line-clamp-4",
} as const;

export { noteSize, type NoteSize } from "./note.model";

/** What waits on somebody, as a note. What a press does is the caller's. */
export function Note(props: NoteProps) {
  const { title, line, box, lead, take } = props;
  const {
    size,
    paper,
    state,
    line: late,
    foot,
    titleLines,
    lines,
  } = notePicks(props);
  return (
    <span className={uiClass("frame", { size, paper, foot })}>
      {box ? (
        <TickBox state={box} size={size === "small" ? size : undefined} />
      ) : lead ? (
        <span className={uiClass("lead", { size })}>{lead}</span>
      ) : null}
      <span className={uiClass("words", { size, state, foot })}>
        <span className={uiClass("title", { size }, CLAMP_CLASS[titleLines])}>
          {title}
        </span>
        {line ? (
          <span
            className={uiClass(
              "line",
              { size, line: late },
              CLAMP_CLASS[lines],
            )}
          >
            {line}
          </span>
        ) : null}
      </span>
      {take ? (
        <span aria-hidden="true" className={uiClass("take", { foot })}>
          <span className={uiClass("takeWord")}>{take}</span>
        </span>
      ) : null}
    </span>
  );
}
