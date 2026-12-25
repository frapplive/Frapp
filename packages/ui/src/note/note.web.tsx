import { webLook } from "../look/web";
import type { NoteLook } from "./note.look";
import { DRAWN, notePicks, type NoteProps } from "./note.model";

const uiClass = webLook<NoteLook>("note");

export { layOf, type NoteLay } from "./note.model";

/** What waits on somebody, as a note. What a press does is the caller's. */
export function Note(props: NoteProps) {
  const { title, line, box, lead } = props;
  const { clipped, ticked, state, line: late, ...paper } = notePicks(props);
  const { size } = paper;
  return (
    <span className={uiClass("frame", paper)}>
      <span aria-hidden="true" className={uiClass("fold", { size })}>
        <svg viewBox={DRAWN.fold.view}>
          <path d={DRAWN.fold.face} className={uiClass("foldFace", paper)} />
        </svg>
      </span>
      {box ? (
        <span aria-hidden="true" className={uiClass("box", { size })}>
          <svg viewBox={DRAWN.box.view} fill="none">
            <path
              d={DRAWN.box.line}
              strokeWidth={DRAWN.box.lineWidth}
              className={uiClass("boxLine")}
            />
            {ticked ? (
              <path
                d={DRAWN.box.tick}
                strokeWidth={DRAWN.box.tickWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                className={uiClass("tick")}
              />
            ) : null}
          </svg>
        </span>
      ) : lead ? (
        <span className={uiClass("lead", { size })}>{lead}</span>
      ) : null}
      <span className={uiClass("words", { size, state })}>
        <span
          className={uiClass(
            "title",
            { size },
            size === "square" ? "fr:line-clamp-3" : "fr:line-clamp-2",
          )}
        >
          {title}
        </span>
        {line ? (
          <span
            className={uiClass("line", { size, line: late }, "fr:line-clamp-2")}
          >
            {line}
          </span>
        ) : null}
      </span>
      {clipped ? (
        <span aria-hidden="true" className={uiClass("clip")}>
          <svg viewBox={DRAWN.clip.view} fill="none">
            <path
              d={DRAWN.clip.wire}
              strokeWidth={DRAWN.clip.width}
              strokeLinecap="round"
              className={uiClass("clipWire")}
            />
          </svg>
        </span>
      ) : null}
    </span>
  );
}
