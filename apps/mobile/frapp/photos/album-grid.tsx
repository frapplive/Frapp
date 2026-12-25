import {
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
  type AlbumBlock,
  albumBlocks,
  largePhotoAt,
} from "@repo/hooks/album-look";
import type { ScreenScroll } from "@/lib/screen-scroll";
import { color, radius, size, space } from "@repo/theme/phone";

const GRID = ALBUM_GRIDS.phone;
const GAP = space[1];

/** The blocks drawn, from the first to before the last. */
type Drawn = { from: number; to: number };

/** Where each block starts under the grid's top, then where the last ends. */
function blockTops(blocks: readonly AlbumBlock[], cell: number): number[] {
  const tops = [0];
  for (const { large } of blocks) {
    const tall = large ? cell * 2 + GAP : cell;
    tops.push(tops[tops.length - 1]! + tall + GAP);
  }
  return tops;
}

/**
 * The blocks to draw for what is on the screen, and as much again above and
 * below it, so a flick doesn't outrun them.
 */
function drawnFor(tops: readonly number[], y: number, tall: number): Drawn {
  const last = tops.length - 1;
  let from = 0;
  while (from < last - 1 && tops[from + 1]! < y - tall) from += 1;
  let to = from + 1;
  while (to < last && tops[to]! < y + tall * 2) to += 1;
  return { from, to };
}

export type AlbumGridHandle = { scrolled: (scroll: ScreenScroll) => void };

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
  /** One photo's own cell. */
  children: (photo: AlbumPhoto, index: number) => ReactNode;
}) {
  const window = useWindowDimensions();
  const { columns } = GRID;
  const cell =
    (window.width - 2 * size.screenInset - (columns - 1) * GAP) / columns;
  const blocks = useMemo(() => albumBlocks(count, GRID), [count]);
  const tops = useMemo(() => blockTops(blocks, cell), [blocks, cell]);
  // Where the grid starts in the page. Until it is laid out, the page is at
  // its top and the grid near enough to it.
  const top = useRef(0);
  const at = useRef({ y: 0, tall: window.height });
  const [drawn, setDrawn] = useState<Drawn>(() =>
    drawnFor(tops, 0, window.height),
  );
  // An album that lost photos has fewer blocks than were drawn of it.
  const to = Math.min(drawn.to, blocks.length);
  const from = Math.min(drawn.from, Math.max(0, to - 1));
  useAlbumReadTo(read, blocks[to - 1]?.end ?? 0, onReadFailed);

  function look() {
    const next = drawnFor(tops, at.current.y - top.current, at.current.tall);
    if (next.from !== from || next.to !== to) setDrawn(next);
  }
  useImperativeHandle(ref, () => ({
    scrolled: ({ y, viewport }) => {
      at.current = { y, tall: viewport || window.height };
      look();
    },
  }));

  const large = { width: cell * 2 + GAP, height: cell * 2 + GAP };
  const small = { width: cell, height: cell };
  const draw = (index: number, box: { width: number; height: number }) => {
    const photo = read.data?.photos[index];
    return (
      <View key={photo?.id ?? index} style={[box, !photo && styles.coming]}>
        {photo ? children(photo, index) : null}
      </View>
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
              {rest.map((index) => draw(index, small))}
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
