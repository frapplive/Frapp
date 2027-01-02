"use client";

import { Picture } from "../drawing/drawing.web";
import { FOCUS_INSIDE_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { pressAttributes } from "../press-name/press-name.web";
import type { KindTileLook } from "./kind-tile.look";
import {
  KIND_TILE_TRACK,
  kindTilePicks,
  type KindTileProps,
} from "./kind-tile.model";

const uiClass = webLook<KindTileLook>("kind-tile");

/** A kind of thing on the calendar, which a press shows or hides. */
export function KindTile(props: KindTileProps) {
  const { name, picture, on, onPress } = props;
  const { state, dot } = kindTilePicks(props);
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={name}
      {...pressAttributes(KIND_TILE_TRACK)}
      onClick={onPress}
      className={uiClass(
        "frame",
        { hover: "fill" },
        `fr:cursor-pointer ${FOCUS_INSIDE_CLASS}`,
      )}
    >
      <Picture name={picture} className={uiClass("picture", { state })} />
      <span
        className={uiClass("name", { state }, "fr:line-clamp-2 fr:break-words")}
      >
        {name}
      </span>
      {/* On one line with the others', however long their names. */}
      <span aria-hidden="true" className={uiClass("dot", dot, "fr:mt-auto")} />
    </button>
  );
}
