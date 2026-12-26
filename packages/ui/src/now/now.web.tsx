import { webLook } from "../look/web";
import type { NowLook } from "./now.look";
import type { NowProps } from "./now.model";

const uiClass = webLook<NowLook>("now");

/** What is happening to it right now. */
export function Now({ word }: NowProps) {
  return (
    <p className={uiClass("frame")}>
      <span aria-hidden="true" className={uiClass("dot")} />
      <span className={uiClass("word")}>{word}</span>
    </p>
  );
}
