import { webLook } from "../look/web";
import type { NoteLook } from "./note.look";
import type { NoteProps } from "./note.model";

const uiClass = webLook<NoteLook>("note");

/** As they were typed, and a long link breaks. */
const WORDS_CLASS = "fr:break-words fr:whitespace-pre-wrap";

/** What somebody wrote about a person. */
export function Note({ face, name, day, words, writing, on, menu }: NoteProps) {
  return (
    <div className={uiClass("frame")}>
      {face}
      <div className={uiClass("main", {}, "fr:min-w-0")}>
        <p className={uiClass("head")}>
          <span className={uiClass("name")}>{name}</span>
          <span className={uiClass("day", { on })}>{day}</span>
        </p>
        {writing ? (
          words
        ) : (
          <p className={uiClass("words", {}, WORDS_CLASS)}>{words}</p>
        )}
      </div>
      {menu ? <span className={uiClass("menu")}>{menu}</span> : null}
    </div>
  );
}
