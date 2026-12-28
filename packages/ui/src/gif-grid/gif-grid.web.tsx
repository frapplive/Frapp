"use client";

import { size, space } from "@repo/theme/tokens";
import { GIF_PICKER_WORDS } from "@repo/validation";
import { useMemo } from "react";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { GifStill, useGifHover } from "../gif-still/gif-still.web";
import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { GifGridLook } from "./gif-grid.look";
import {
  GIF_PLACES,
  type GifChoice,
  type GifGridProps,
  gifTileTall,
  gifTileWidth,
  gifTwoColumns,
} from "./gif-grid.model";

const uiClass = webLook<GifGridLook>("gif-grid");
/** Two columns across the popover, inside its inset. */
const WIDTH = gifTileWidth(size.popover - space[3] * 2);
const GRID_CLASS = "fr:transition-opacity fr:duration-micro";
const COLUMN_CLASS = "fr:m-0 fr:list-none fr:p-0";
const TILE_CLASS = `fr:relative fr:cursor-pointer ${FOCUS_CLASS}`;
const PICTURE_CLASS = "fr:block fr:size-full fr:object-cover";
const STAR_CLASS = `fr:absolute fr:cursor-pointer ${REACH_CLASS} ${FOCUS_CLASS}`;
/** Until it is kept: while its GIF is pointed at or holds the focus. */
const STAR_OVER_CLASS = `${STAR_CLASS} fr:hidden fr:group-hover:flex fr:group-focus-visible-within:flex`;

/**
 * The GIFs there are to pick from. One click sends, with no preview. A star
 * on a GIF's corner keeps it in their favorites.
 */
export function GifGrid<Gif extends GifChoice>({
  gifs,
  waiting = false,
  autoplay,
  isStarred,
  onStar,
  onPick,
}: GifGridProps<Gif>) {
  const columns = useMemo(() => gifTwoColumns(gifs, WIDTH), [gifs]);
  return (
    <div
      className={uiClass(
        "grid",
        { now: waiting ? "waiting" : undefined },
        GRID_CLASS,
      )}
    >
      {columns.map((column, index) => (
        <ul key={index} className={uiClass("column", {}, COLUMN_CLASS)}>
          {column.map((gif) => (
            <li key={gif.id} className="fr:group fr:relative">
              <GifTile
                gif={gif}
                autoplay={autoplay}
                onPick={() => onPick(gif)}
              />
              <GifStar
                starred={isStarred(gif.id)}
                onPress={() => onStar(gif)}
              />
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}

/** A press sends it, so one held still carries no "GIF" mark. */
function GifTile({
  gif,
  autoplay,
  onPick,
}: {
  gif: GifChoice;
  autoplay: boolean;
  onPick: () => void;
}) {
  const { playing, on } = useGifHover();
  const height = gifTileTall(gif, WIDTH);
  return (
    <button
      type="button"
      onClick={onPick}
      aria-label={GIF_PICKER_WORDS.send(gif.title)}
      className={uiClass("tile", { press: "tile" }, TILE_CLASS)}
      style={{ height }}
      {...(autoplay ? {} : on)}
    >
      {autoplay ? (
        <img
          src={gif.preview.url}
          alt=""
          loading="lazy"
          decoding="async"
          className={PICTURE_CLASS}
        />
      ) : (
        <GifStill
          url={gif.preview.url}
          width={Math.round(WIDTH)}
          height={Math.round(height)}
          playing={playing}
          className={PICTURE_CLASS}
        />
      )}
    </button>
  );
}

const GifStar = ({
  starred,
  onPress,
}: {
  starred: boolean;
  onPress: () => void;
}) => (
  <button
    type="button"
    onClick={onPress}
    aria-pressed={starred}
    aria-label={starred ? GIF_PICKER_WORDS.unstar : GIF_PICKER_WORDS.star}
    className={uiClass(
      "star",
      { star: starred ? "kept" : undefined },
      starred ? STAR_CLASS : STAR_OVER_CLASS,
    )}
  >
    <Symbol name={starred ? "starred" : "star"} size="small" />
  </button>
);

/** What holds their place while they load. */
export const GifPlaces = () => (
  <div className={uiClass("grid")} aria-hidden="true">
    {GIF_PLACES.map((column, index) => (
      <div key={index} className={uiClass("column")}>
        {column.map((place, row) => (
          <span key={row} className={uiClass("tile", { place })} />
        ))}
      </div>
    ))}
  </div>
);
