"use client";

import type { ReactNode } from "react";
import { CardPress, CardRead } from "../card-press/card-press.web";
import { wide } from "../look/share";
import { webLook } from "../look/web";
import { Symbol } from "../symbol/symbol.web";
import type { ChapterTileLook } from "./chapter-tile.look";
import { chapterTileDrawn, type ChapterTileProps } from "./chapter-tile.model";

const uiClass = webLook<ChapterTileLook>("chapter-tile");

/** Chapters as tiles: two to a line, and more where there is room. */
export const ChapterTiles = ({ children }: { children: ReactNode }) => (
  <div className="fr:@container">
    <ul className="fr:m-0 fr:grid fr:list-none fr:grid-cols-2 fr:gap-2.5 fr:p-0 fr:@property-fold:grid-cols-3 fr:@tiles-wide:grid-cols-4 fr:@two-up:grid-cols-6">
      {children}
    </ul>
  </div>
);

/** One chapter: a press opens who came, for someone who may read the names. */
export function ChapterTile({
  onOpen,
  ...props
}: ChapterTileProps & { onOpen?: () => void }) {
  const { chapter, count, current, track } = props;
  const { letters, stub, light, full, fills, picks, spoken } =
    chapterTileDrawn(props);
  const ring = current ? "current" : undefined;
  const drawn = (
    <span className={uiClass("frame", {}, "fr:h-full")}>
      <span
        className={uiClass("cut", {}, "fr:relative")}
        style={{ backgroundImage: light }}
      >
        <span
          className={uiClass("top")}
          style={full ? { backgroundColor: stub } : undefined}
        >
          <span
            className={uiClass("letters", picks, "fr:min-w-0 fr:truncate")}
            style={full ? undefined : { color: stub }}
          >
            {letters}
          </span>
          {full ? (
            <span className={uiClass("done", picks)}>
              <Symbol name="done" size="small" />
            </span>
          ) : null}
        </span>
        <span className={uiClass("rest")}>
          <span className={uiClass("name", {}, "fr:break-words")}>
            {chapter.name}
          </span>
          <span className={uiClass("count", {}, "fr:tabular-nums")}>
            {count}
          </span>
        </span>
        {fills === null ? null : (
          <span className={uiClass("track")}>
            <span
              className={uiClass("fill", {}, "fr:block")}
              style={{ width: wide(fills), backgroundColor: stub }}
            />
          </span>
        )}
      </span>
    </span>
  );
  return (
    <li className="fr:min-w-0">
      {onOpen && track ? (
        <CardPress
          fills
          track={track}
          label={spoken}
          ring={ring}
          onClick={onOpen}
        >
          {drawn}
        </CardPress>
      ) : (
        <CardRead label={spoken} ring={ring}>
          {drawn}
        </CardRead>
      )}
    </li>
  );
}
