import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { ReadMarkLook } from "./read-mark.look";
import { readMarkDrawn, type ReadMarkProps } from "./read-mark.model";

const uiClass = webLook<ReadMarkLook>("read-mark");

/** On a conversation's row: the mark alone, its word said. */
export function ReadMark({ status }: ReadMarkProps) {
  const { symbol, words } = readMarkDrawn(status);
  return (
    <span className={uiClass("mark", { status })}>
      <Symbol name={symbol} size="small" label={words} />
    </span>
  );
}

/** Under the message itself, with its word. */
export function ReadLine({ status }: ReadMarkProps) {
  return (
    <p className={uiClass("line")}>
      <ReadMark status={status} />
      <span aria-hidden="true" className={uiClass("words")}>
        {readMarkDrawn(status).words}
      </span>
    </p>
  );
}
