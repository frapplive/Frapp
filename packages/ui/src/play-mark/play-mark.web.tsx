import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { PlayMarkLook } from "./play-mark.look";
import type { PlayMarkProps } from "./play-mark.model";

const uiClass = webLook<PlayMarkLook>("play-mark");

/**
 * The round play mark over a video's first frame: a sent video, a video
 * link's card, a thumbnail in the viewer's strip. It stands in the middle of
 * the picture, which is `relative`, and takes no presses.
 */
export function PlayMark({ size = "large" }: PlayMarkProps) {
  return (
    <span
      aria-hidden="true"
      className={uiClass(
        "frame",
        { size },
        "fr:pointer-events-none fr:absolute fr:inset-0 fr:m-auto",
      )}
    >
      <Symbol name="play" size={size} className="fr:text-text" />
    </span>
  );
}
