import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { DoneMarkLook } from "./done-mark.look";
import type { DoneMarkProps } from "./done-mark.model";

const uiClass = webLook<DoneMarkLook>("done-mark");

/** Whether one step of a list is done. Its row says the same in words. */
export function DoneMark({ done }: DoneMarkProps) {
  return (
    <span
      aria-hidden="true"
      className={uiClass("frame", { state: done ? "done" : undefined })}
    >
      {done ? <Symbol name="check" size="small" /> : null}
    </span>
  );
}
