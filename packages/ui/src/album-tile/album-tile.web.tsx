"use client";

import { coverShade } from "@repo/theme/tokens";
import { albumLockWord, photoCountLabel } from "@repo/validation";
import { EmojiText } from "../emoji/emoji.web";
import { FOCUS_CLASS } from "../focus/focus.web";
import { webLook } from "../look/web";
import { PhotoFade } from "../photo-fade/photo-fade.web";
import { pressAttributes } from "../press-name/press-name.web";
import { Symbol } from "../symbol/symbol.web";
import type { AlbumTileLook } from "./album-tile.look";
import {
  ALBUM_TILE_TRACK,
  albumTilePicks,
  type AlbumTileProps,
} from "./album-tile.model";

const uiClass = webLook<AlbumTileLook>("album-tile");

/**
 * A cover's shape: the newest wide, the rest upright. In one line the taller
 * of them sets the height, and the others fill it.
 */
const shapeClass = (lead?: boolean) =>
  `fr:size-full ${lead ? "fr:aspect-5/3" : "fr:aspect-4/5"}`;

/** One album, by its cover. A press opens it. */
export function AlbumTile({
  title,
  photos,
  limitedTo,
  lead,
  cover,
  warm,
  onClick,
}: AlbumTileProps & {
  /** `warmsAddress` of where a click goes. */
  warm?: { "data-warm": string };
  onClick: () => void;
}) {
  const picks = albumTilePicks({ lead });
  return (
    <button
      {...pressAttributes(ALBUM_TILE_TRACK)}
      {...warm}
      type="button"
      onClick={onClick}
      className={uiClass(
        "frame",
        {},
        `fr:cursor-pointer fr:text-left ${shapeClass(lead)} ${FOCUS_CLASS}`,
      )}
    >
      {cover ? (
        <>
          {cover}
          <PhotoFade stops={coverShade.tile} />
        </>
      ) : (
        <span className={uiClass("empty")}>
          <Symbol name="photo" size="large" />
        </span>
      )}
      <span className={uiClass("words")}>
        <span className={uiClass("name")}>
          <span className={uiClass("title", picks, "fr:truncate")}>
            <EmojiText text={title} />
          </span>
          {limitedTo ? (
            <span className={uiClass("lock")}>
              <Symbol
                name="lock"
                size="small"
                label={albumLockWord(limitedTo)}
              />
            </span>
          ) : null}
        </span>
        <span className={uiClass("count", {}, "fr:truncate fr:tabular-nums")}>
          {photoCountLabel(photos)}
        </span>
      </span>
    </button>
  );
}

/** An album's place while Photos loads. */
export const AlbumTileBar = ({ lead }: Pick<AlbumTileProps, "lead">) => (
  <span className={uiClass("frame", {}, shapeClass(lead))} />
);
