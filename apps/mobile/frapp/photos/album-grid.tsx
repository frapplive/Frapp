import {
  memo,
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { type AlbumPhoto, type AlbumRead, useAlbumReadTo } from "@repo/hooks";
import {
  ALBUM_GRIDS,
  type AlbumBlocksDrawn,
  albumBlocks,
  albumBlocksNear,
  albumBlockTops,
  firstLargeSide,
  largePhotoAt,
} from "@repo/hooks/album-look";
import type { ScreenScroll } from "@/lib/screen-scroll";
import { color, radius, size, space } from "@repo/theme/phone";

const GRID = ALBUM_GRIDS.phone;
const GAP = space[1];

export type AlbumGridHandle = { scrolled: (scroll: ScreenScroll) => void };

/** One photo's own cell. */
type DrawPhoto = (photo: AlbumPhoto, index: number) => ReactNode;

/** Drawn once: a scroll brings lines in and out, and leaves the rest alone. */
const Cell = memo(function Cell({
  photo,
  index,
  side,
  draw,
}: {
  photo: AlbumPhoto | undefined;
  index: number;
  side: number;
  draw: DrawPhoto;
}) {
  return (
    <View style={[{ width: side, height: side }, !photo && styles.coming]}>
      {photo ? draw(photo, index) : null}
    </View>
  );
});

/**
 * An album's photos on the phone, three to a line with a large one every few
 * (`albumBlocks`), and only the lines near the screen drawn: an album a
 * channel keeps can hold thousands. The rest hold their place, so the page is
 * its whole length from the start and opens again where it was. A photo not
 * read yet is a grey square until its page is.
 *
 * The screen hands its scroll to `ref`, rather than as a prop that would draw
 * the page again on every move of it.
 */
export function AlbumGrid({
  ref,
  read,
  count,
  onReadFailed,
  children,
}: {
  ref: Ref<AlbumGridHandle>;
  read: AlbumRead;
  /** Every photo of it, read or not (`albumLength`). */
  count: number;
  onReadFailed: (error: unknown) => void;
  children: DrawPhoto;
}) {
  const window = useWindowDimensions();
  const { columns } = GRID;
  const cell =
    (window.width - 2 * size.screenInset - (columns - 1) * GAP) / columns;
  const side = firstLargeSide(read.data);
  const blocks = useMemo(() => albumBlocks(count, GRID, side), [count, side]);
  const tops = useMemo(() => albumBlockTops(blocks, cell, GAP), [blocks, cell]);
  // Where the grid starts in the page. Until it is laid out, the page is at
  // its top and the grid near enough to it.
  const top = useRef(0);
  const at = useRef({ y: 0, tall: window.height });
  const [drawn, setDrawn] = useState<AlbumBlocksDrawn>(() =>
    albumBlocksNear(tops, 0, window.height),
  );
  // An album that lost photos has fewer blocks than were drawn of it.
  const to = Math.min(drawn.to, blocks.length);
  const from = Math.min(drawn.from, Math.max(0, to - 1));
  useAlbumReadTo(read, blocks[to - 1]?.end ?? 0, onReadFailed);

  function look() {
    const next = albumBlocksNear(
      tops,
      at.current.y - top.current,
      at.current.tall,
    );
    if (next.from !== from || next.to !== to) setDrawn(next);
  }
  useImperativeHandle(ref, () => ({
    scrolled: ({ y, viewport }) => {
      at.current = { y, tall: viewport || window.height };
      look();
    },
  }));

  const large = cell * 2 + GAP;
  const draw = (index: number, side: number) => {
    const photo = read.data?.photos[index];
    return (
      <Cell
        key={photo?.id ?? index}
        photo={photo}
        index={index}
        side={side}
        draw={children}
      />
    );
  };
  return (
    <View
      style={[styles.grid, { height: tops[blocks.length]! - GAP }]}
      onLayout={(event) => {
        top.current = event.nativeEvent.layout.y;
        look();
      }}
    >
      {blocks.slice(from, to).map((block, offset) => {
        const place = from + offset;
        const big = largePhotoAt(block, GRID);
        const rest = Array.from(
          { length: block.end - block.start },
          (_, step) => block.start + step,
        ).filter((index) => index !== big);
        return (
          <View key={block.start} style={[styles.block, { top: tops[place] }]}>
            {block.large === "left" ? draw(big!, large) : null}
            <View style={big === null ? styles.line : styles.beside}>
              {rest.map((index) => draw(index, cell))}
            </View>
            {block.large === "right" ? draw(big!, large) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { marginHorizontal: size.screenInset },
  block: {
    position: "absolute",
    left: 0,
    right: 0,
    flexDirection: "row",
    gap: GAP,
  },
  line: { flexDirection: "row", gap: GAP },
  beside: { gap: GAP },
  coming: { borderRadius: radius.group, backgroundColor: color.fillActive },
});
