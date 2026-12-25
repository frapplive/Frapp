"use client";

import {
  memo,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useAlbumReadTo, type AlbumPhoto, type AlbumRead } from "@repo/hooks";
import {
  ALBUM_GRIDS,
  albumBlocks,
  albumBlocksNear,
  albumBlockTops,
  firstLargeSide,
  largePhotoAt,
  type AlbumBlocksDrawn,
} from "@repo/hooks/album-look";
import { container, space } from "@repo/theme/tokens";
import { cn } from "../ui/cn";
import { useElementWidth } from "../ui/element-width";
import { PHOTO_CORNER_CLASS } from "./photo-square";

const GAP = space[1.5];

/** Drawn before the grid is measured: a window of them, at most. */
const FIRST_BLOCKS = 8;

/** The room of a photo drawn large: two of the others, each way. */
const LARGE_CLASS = "fr:col-span-2 fr:row-span-2";

/** One photo's own cell, an `li` that takes the room its class says. */
type DrawPhoto = (
  photo: AlbumPhoto,
  index: number,
  roomClass: string | undefined,
) => ReactNode;

/** Drawn once: a scroll brings lines in and out, and leaves the rest alone. */
const Cell = memo(function Cell({
  photo,
  index,
  roomClass,
  draw,
}: {
  photo: AlbumPhoto | undefined;
  index: number;
  roomClass: string | undefined;
  draw: DrawPhoto;
}) {
  return photo ? (
    draw(photo, index, roomClass)
  ) : (
    <li
      aria-hidden="true"
      className={cn(
        "fr:aspect-square fr:bg-fill-active",
        PHOTO_CORNER_CLASS,
        roomClass,
      )}
    />
  );
});

/**
 * An album's photos, six to a line with a large one every few (`albumBlocks`),
 * or as the phone draws them in a narrow pane. Only the lines near the window
 * are drawn: an album a channel keeps can hold thousands. The rest hold their
 * place, so the page is its whole length from the start and opens again where
 * it was. A photo not read yet is a grey square until its page is.
 */
export function AlbumGrid({
  scroller,
  read,
  count,
  onReadFailed,
  children,
}: {
  /** What the grid scrolls in. */
  scroller: RefObject<HTMLElement | null>;
  read: AlbumRead;
  /** Every photo of it, read or not (`albumLength`). */
  count: number;
  onReadFailed: (error: unknown) => void;
  children: DrawPhoto;
}) {
  const { ref, width } = useElementWidth<HTMLUListElement>();
  const narrow = width !== null && width < container.photosWide;
  const grid = narrow ? ALBUM_GRIDS.phone : ALBUM_GRIDS.web;
  const cell = ((width ?? 0) - (grid.columns - 1) * GAP) / grid.columns;
  const side = firstLargeSide(read.data);
  const blocks = useMemo(
    () => albumBlocks(count, grid, side),
    [count, grid, side],
  );
  const tops = useMemo(
    () => (cell > 0 ? albumBlockTops(blocks, cell, GAP) : null),
    [blocks, cell],
  );
  const [near, setNear] = useState<AlbumBlocksDrawn>({
    from: 0,
    to: FIRST_BLOCKS,
  });
  // An album that lost photos has fewer blocks than were drawn of it.
  const to = Math.min(near.to, blocks.length);
  const from = Math.min(near.from, Math.max(0, to - 1));
  useAlbumReadTo(read, blocks[to - 1]?.end ?? 0, onReadFailed);

  useLayoutEffect(() => {
    const box = scroller.current;
    const list = ref.current;
    if (!box || !list || !tops) return;
    const look = () => {
      const y =
        box.getBoundingClientRect().top - list.getBoundingClientRect().top;
      const next = albumBlocksNear(tops, y, box.clientHeight);
      setNear((held) =>
        held.from === next.from && held.to === next.to ? held : next,
      );
    };
    look();
    box.addEventListener("scroll", look, { passive: true });
    window.addEventListener("resize", look);
    return () => {
      box.removeEventListener("scroll", look);
      window.removeEventListener("resize", look);
    };
  }, [scroller, ref, tops]);

  return (
    <ul
      ref={ref}
      role="list"
      className={cn(
        "fr:m-0 fr:grid fr:list-none fr:gap-1.5 fr:p-0",
        narrow ? "fr:grid-cols-3" : "fr:grid-cols-6",
      )}
      // The lines not drawn, above and below.
      style={
        tops
          ? {
              paddingTop: tops[from],
              paddingBottom: tops[blocks.length]! - tops[to]!,
            }
          : undefined
      }
    >
      {blocks.slice(from, to).flatMap((block) => {
        const large = largePhotoAt(block, grid);
        return Array.from({ length: block.end - block.start }, (_, step) => {
          const index = block.start + step;
          const photo = read.data?.photos[index];
          return (
            <Cell
              key={photo?.id ?? index}
              photo={photo}
              index={index}
              roomClass={index === large ? LARGE_CLASS : undefined}
              draw={children}
            />
          );
        });
      })}
    </ul>
  );
}
