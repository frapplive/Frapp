import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { PhotoSquareLook } from "./photo-square.look";
import { photoSquarePicks, type PhotoSquareProps } from "./photo-square.model";

const uiClass = webLook<PhotoSquareLook>("photo-square");
const PICKED_CLASS =
  "fr:relative fr:outline-2 fr:-outline-offset-2 fr:outline-accent-primary fr:outline-solid";

/** One photo cropped to a square. */
export function PhotoSquare({
  picture,
  small,
  picked = false,
  children,
}: PhotoSquareProps & {
  /** Lined in the chapter's color, just inside its edge. */
  picked?: boolean;
}) {
  return (
    <span
      className={uiClass(
        "frame",
        photoSquarePicks({ small }),
        picked ? PICKED_CLASS : "fr:relative",
      )}
    >
      {picture ?? <Symbol name="photo" size="regular" />}
      {children}
    </span>
  );
}
