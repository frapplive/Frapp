import { webLook } from "../look/web";
import type { PersonLook } from "./person.look";
import type { PersonProps } from "./person.model";

const uiClass = webLook<PersonLook>("person");

/** A person in a row of them. What a press does is the caller's, around it. */
export function Person({ face, name, line, note }: PersonProps) {
  return (
    <span className={uiClass("frame")}>
      {face}
      <span className={uiClass("words")}>
        <span className={uiClass("name", {}, "fr:line-clamp-1")}>{name}</span>
        {line ? (
          <span className={uiClass("line", {}, "fr:line-clamp-3")}>{line}</span>
        ) : null}
        {note ? (
          <span className={uiClass("note", {}, "fr:line-clamp-2")}>{note}</span>
        ) : null}
      </span>
    </span>
  );
}
