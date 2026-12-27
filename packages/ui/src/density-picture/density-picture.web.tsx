import { shapeSets } from "@repo/theme/tokens";
import { webLook } from "../look/web";
import type { DensityPictureLook } from "./density-picture.look";
import {
  PICTURE_PANES,
  type DensityPictureProps,
} from "./density-picture.model";

const uiClass = webLook<DensityPictureLook>("density-picture");

/** A density, drawn at its own sizes. Its name under it says it in words. */
export function DensityPicture({ density }: DensityPictureProps) {
  const { size } = shapeSets[density];
  return (
    <span
      aria-hidden="true"
      className={uiClass("page")}
      style={{ padding: size.windowInset, gap: size.paneGap }}
    >
      {PICTURE_PANES.map((rows) => (
        <span key={rows[0]} className={uiClass("pane")}>
          {rows.map((row) => (
            <span key={row} className={uiClass("row")}>
              <span className={uiClass("face")} />
              <span className={uiClass("lines")}>
                <span className={uiClass("line", { of: "name" })} />
                <span className={uiClass("line", { of: "words" })} />
              </span>
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}
