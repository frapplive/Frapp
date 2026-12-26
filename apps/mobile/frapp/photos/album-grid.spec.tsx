import { createRef } from "react";
import { Text } from "react-native";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AlbumPhoto, AlbumRead } from "@repo/hooks";
import { color, size, space } from "@repo/theme/phone";
import { flatStyle } from "@/test/flat-style";
import { screenText } from "@/test/screen-text";
import { AlbumGrid, type AlbumGridHandle } from "./album-grid";

/**
 * An album's photos on the phone (`spec/behavior/photos.md` § Screens): the
 * large ones among the lines, only the lines near the screen drawn, a grey
 * square for a photo not read yet, and the next page asked for as it comes
 * near.
 */
const VIEWPORT = 874;
const GAP = space[1];
const CELL = (402 - 2 * size.screenInset - 2 * GAP) / 3;

const fetchNextPage = vi.fn<() => Promise<unknown>>();
const onReadFailed = vi.fn<(error: unknown) => void>();
/** An album of `of` photos with the first `held` of them read. */
const readOf = (held: number, of: number, isFetchingNextPage = false) =>
  ({
    data: {
      photos: Array.from({ length: held }, (_, at) => ({
        id: `p-${at + 1}`,
      })) as AlbumPhoto[],
    },
    hasNextPage: held < of,
    isFetchingNextPage,
    fetchNextPage,
  }) as unknown as AlbumRead;

let tree: ReactTestRenderer | undefined;
const grid = createRef<AlbumGridHandle>();
const cell = vi.fn((photo: AlbumPhoto, index: number) => (
  <Text>{`${index + 1}:${photo.id}`}</Text>
));
const ui = (read: AlbumRead, count: number) => (
  <AlbumGrid ref={grid} read={read} count={count} onReadFailed={onReadFailed}>
    {cell}
  </AlbumGrid>
);
const draw = (read: AlbumRead, count: number) =>
  act(async () => {
    tree = create(ui(read, count));
  });
const redraw = (read: AlbumRead, count: number) =>
  act(async () => tree!.update(ui(read, count)));
/** The page is scrolled to `y`, the grid's own top being at its top. */
const scrollTo = (y: number) =>
  act(async () =>
    grid.current!.scrolled({ y, viewport: VIEWPORT, content: 200_000 }),
  );

const styleOf = (node: ReactTestInstance) => flatStyle(node.props.style);
const views = (keep: (style: Record<string, unknown>) => boolean) =>
  tree!.root.findAll(
    (node) => (node.type as unknown) === "View" && keep(styleOf(node)),
  );
const whole = () => views((style) => style.height !== undefined)[0]!;
/** The lines drawn, each with where it starts and ends in the grid. */
const lines = () =>
  views((style) => style.position === "absolute").map((line) => {
    const top = styleOf(line).top as number;
    const tallest = Math.max(
      ...squaresIn(line).map((square) => styleOf(square).height as number),
    );
    return { top, end: top + tallest };
  });
const squaresIn = (within: ReactTestInstance) =>
  within.findAll(
    (node) =>
      (node.type as unknown) === "View" &&
      typeof styleOf(node).width === "number" &&
      styleOf(node).width === styleOf(node).height,
  );
const squares = () => squaresIn(tree!.root);
/** "12:p-12": each photo drawn, by its place in the album. */
const photosDrawn = () => screenText(tree!).split("\n").filter(Boolean);
/** The photos drawn two lines tall, and the side of their lines each is on. */
const largePhotos = () =>
  views((style) => style.position === "absolute").flatMap((line) => {
    const inLine = squaresIn(line);
    return inLine
      .filter((square) => styleOf(square).width === CELL * 2 + GAP)
      .map((square) => [
        square.findByType("Text" as never).children.join(""),
        square === inLine[0] ? "left" : "right",
      ]);
  });
const greySquares = () =>
  squares().filter(
    (square) => styleOf(square).backgroundColor === color.fillActive,
  );

beforeEach(() => {
  vi.clearAllMocks();
  fetchNextPage.mockReset().mockResolvedValue({});
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("AlbumGrid", () => {
  it("draws every photo once, a large one every few lines on one side and then the other", async () => {
    await draw(readOf(20, 20), 20);
    expect([...photosDrawn()].sort()).toEqual(
      Array.from({ length: 20 }, (_, at) => `${at + 1}:p-${at + 1}`).sort(),
    );
    // Each ends its own first line, or starts it.
    expect(largePhotos()).toEqual([
      ["1:p-1", "left"],
      ["11:p-11", "right"],
    ]);
  });

  it("starts with a large one at the right when the first photo is the cover, which is already large above it", async () => {
    const read = readOf(20, 20);
    Object.assign(read.data!, { cover_first: true });
    await draw(read, 20);
    expect(largePhotos()).toEqual([
      ["2:p-2", "right"],
      ["10:p-10", "left"],
    ]);
  });

  it("draws a photo once while it is near the screen, however far the page moves", async () => {
    await draw(readOf(2000, 2000), 2000);
    for (let y = 0; y <= VIEWPORT; y += 40) await scrollTo(y);
    const drawnOf = cell.mock.calls.map(([photo]) => photo.id);
    // The first is still near a screen down, and more came in under it.
    expect(photosDrawn()).toContain("1:p-1");
    expect(drawnOf.length).toBeGreaterThan(30);
    expect(new Set(drawnOf).size).toBe(drawnOf.length);
  });

  it("draws only the lines near the screen of a 2,000-photo album, on a page of its whole length", async () => {
    await draw(readOf(2000, 2000), 2000);
    const length = styleOf(whole()).height as number;
    // 9 photos to every 4 lines.
    expect(length).toBeGreaterThan((2000 / 9) * 4 * CELL);
    for (const y of [0, 30_000, length - VIEWPORT]) {
      await scrollTo(y);
      expect(squares().length).toBeLessThan(80);
      const drawn = lines();
      // All that shows is drawn, with no gap in it, and nothing far off.
      expect(drawn[0]!.top).toBeLessThanOrEqual(y);
      expect(drawn.at(-1)!.end).toBeGreaterThanOrEqual(
        Math.min(y + VIEWPORT, length) - 0.01,
      );
      drawn.slice(1).forEach((line, at) => {
        expect(line.top - drawn[at]!.end).toBeCloseTo(GAP);
      });
      expect(drawn[0]!.end).toBeGreaterThan(y - VIEWPORT - 3 * CELL);
      expect(drawn.at(-1)!.top).toBeLessThan(y + 2 * VIEWPORT);
      expect(styleOf(whole()).height).toBe(length);
    }
    expect(photosDrawn()).toContain("2000:p-2000");
    expect(photosDrawn()).not.toContain("1:p-1");
  });

  it("looks from its own top, under what is above it on the page", async () => {
    await draw(readOf(2000, 2000), 2000);
    act(() =>
      whole().props.onLayout({ nativeEvent: { layout: { y: 20_000 } } }),
    );
    await scrollTo(20_000);
    expect(photosDrawn()).toContain("1:p-1");
  });

  it("holds a photo not read yet as a grey square, and draws it there once its page is", async () => {
    await draw(readOf(10, 40), 40);
    expect(photosDrawn()).toHaveLength(10);
    const held = squares().length;
    expect(greySquares()).toHaveLength(held - 10);
    const length = styleOf(whole()).height;
    await redraw(readOf(40, 40), 40);
    expect(greySquares()).toHaveLength(0);
    expect(squares()).toHaveLength(held);
    expect(photosDrawn()).toContain("11:p-11");
    expect(styleOf(whole()).height).toBe(length);
  });

  it("asks for the next page as photos not read come near, and not before", async () => {
    await draw(readOf(90, 2000), 2000);
    // The 90 are 40 lines; past them, nothing is read.
    const end = 40 * (CELL + GAP);
    await scrollTo(end - 3 * VIEWPORT);
    expect(fetchNextPage).not.toHaveBeenCalled();
    await scrollTo(end - VIEWPORT);
    expect(fetchNextPage).toHaveBeenCalledOnce();
  });

  it("asks for one page at a time, and for the next once that is read, while it is still short", async () => {
    await draw(readOf(10, 2000, true), 2000);
    expect(fetchNextPage).not.toHaveBeenCalled();
    await redraw(readOf(20, 2000), 2000);
    expect(fetchNextPage).toHaveBeenCalledOnce();
  });

  it("tells of a page that couldn't be read, and asks again only as the member moves on", async () => {
    const error = { statusCode: 500 };
    fetchNextPage.mockResolvedValue({ isFetchNextPageError: true, error });
    await draw(readOf(10, 2000), 2000);
    expect(onReadFailed).toHaveBeenCalledExactlyOnceWith(error);
    await redraw(readOf(10, 2000), 2000);
    expect(fetchNextPage).toHaveBeenCalledOnce();
    await scrollTo(1_000);
    expect(fetchNextPage).toHaveBeenCalledTimes(2);
  });

  it("still shows its last photos after losing some while scrolled to its end", async () => {
    await draw(readOf(300, 300), 300);
    await scrollTo((styleOf(whole()).height as number) - VIEWPORT);
    expect(photosDrawn()).toContain("300:p-300");
    await redraw(readOf(40, 40), 40);
    expect(photosDrawn()).toContain("40:p-40");
  });
});
