import { webLook } from "../look/web";
import type { NoteLook } from "./note.look";
import type { NoteProps } from "./note.model";

const uiClass = webLook<NoteLook>("note");

/** What somebody wrote about a person. */
export function Note({ face, name, day, words, writing, menu }: NoteProps) {
  return (
    <div className={uiClass("frame")}>
      {face}
      <div className={uiClass("main")}>
        <p className={uiClass("head")}>
          <span className={uiClass("name")}>{name}</span>
          <span className={uiClass("day")}>{day}</span>
        </p>
        {writing ? (
          words
        ) : (
          <p className={uiClass("words", {}, "fr:whitespace-pre-wrap")}>
            {words}
          </p>
        )}
      </div>
      {menu ? <span className={uiClass("menu")}>{menu}</span> : null}
    </div>
  );
}
