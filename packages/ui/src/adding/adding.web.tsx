import { Glyph } from "../glyph/glyph.web";
import { webLook } from "../look/web";
import type { AddingLook } from "./adding.look";
import type { AddingProps } from "./adding.model";

const uiClass = webLook<AddingLook>("adding");

/** What adds one more to a list. The press around it is the caller's. */
export function Adding({ words }: AddingProps) {
  return (
    <span className={uiClass("frame")}>
      <Glyph name="plus" tone="page" />
      <span className={uiClass("words")}>{words}</span>
    </span>
  );
}
