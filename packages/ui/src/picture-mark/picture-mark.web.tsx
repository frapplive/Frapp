import { webLook } from "../look/web";
import type { PictureMarkLook } from "./picture-mark.look";
import type { PictureMarkProps } from "./picture-mark.model";

const uiClass = webLook<PictureMarkLook>("picture-mark");

/**
 * A word on a picture's corner. The picture is `relative`, and says the same
 * itself where it should be read out.
 */
export function PictureMark({ says, words, covered }: PictureMarkProps) {
  const over = covered ? "cover" : undefined;
  return (
    <span aria-hidden="true" className={uiClass("frame", { says, over })}>
      <span className={uiClass("words", { says }, "fr:tabular-nums")}>
        {words}
      </span>
    </span>
  );
}
