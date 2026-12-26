import { webLook } from "../look/web";
import type { FileTileLook } from "./file-tile.look";
import type { FileTileProps } from "./file-tile.model";

const uiClass = webLook<FileTileLook>("file-tile");

/** What kind of file it is. The row beside it says so in words. */
export function FileTile({ says, color }: FileTileProps) {
  return (
    <span aria-hidden="true" className={uiClass("frame", { color })}>
      {typeof says === "string" ? (
        <span className={uiClass("letters")}>{says}</span>
      ) : (
        says.mark
      )}
    </span>
  );
}
