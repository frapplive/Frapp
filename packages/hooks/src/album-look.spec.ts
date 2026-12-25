import { ALBUM_FIRST_PAGE, ALBUM_NEXT_PAGE } from "@repo/validation";
import { describe, expect, it } from "vitest";
import {
  ALBUM_GRIDS,
  COVER_MIDDLE,
  albumBlocks,
  albumBlocksNear,
  albumBlockTops,
  albumFaces,
  albumWhen,
  coverDragAxis,
  coverFocusAfterDrag,
  coverFocusAfterStep,
  coverPosition,
  coverRoom,
  firstLargeSide,
  largePhotoAt,
  wholeFocus,
} from "./album-look";
import type { PhotoAlbum } from "./use-photo-albums";

const { web, phone } = ALBUM_GRIDS;
/** Every length an album's first screens can have. */
const COUNTS = Array.from({ length: 61 }, (_, count) => count);

describe.each([
  ["web", web, 9],
  ["the phone", phone, 3],
] as const)("albumBlocks on %s", (_, grid, withLarge) => {
  it("draws every photo once, in order, however many there are", () => {
    for (const count of COUNTS) {
      const drawn = albumBlocks(count, grid).flatMap(({ start, end }) =>
        Array.from({ length: end - start }, (_, step) => start + step),
      );
      expect(drawn).toEqual(COUNTS.slice(0, count));
    }
  });

  it("fills every line but the last", () => {
    for (const count of COUNTS) {
      const blocks = albumBlocks(count, grid);
      blocks.forEach(({ start, end, large }, at) => {
        const full = large ? withLarge : grid.columns;
        if (large || at < blocks.length - 1) expect(end - start).toBe(full);
        else expect(end - start).toBeLessThanOrEqual(full);
      });
    }
  });

  it("puts the first large photo at the left, and each one after on the other side", () => {
    for (const count of COUNTS) {
      const sides = albumBlocks(count, grid).flatMap(({ large }) =>
        large ? [large] : [],
      );
      expect(sides).toEqual(
        sides.map((_, at) => (at % 2 === 0 ? "left" : "right")),
      );
    }
  });

  it("draws the grid's plain lines between two large ones", () => {
    const larges = albumBlocks(60, grid).flatMap(({ large }, at) =>
      large ? [at] : [],
    );
    expect(larges.length).toBeGreaterThan(2);
    larges.forEach((at, nth) => expect(at).toBe(nth * (1 + grid.linesBetween)));
  });

  it("has a large photo as soon as there are enough to go beside it, and never before", () => {
    const larges = (count: number) =>
      albumBlocks(count, grid).filter(({ large }) => large).length;
    expect(larges(withLarge - 1)).toBe(0);
    expect(larges(withLarge)).toBe(1);
  });

  it("ends each page the apps ask for on a whole repeat, so the next moves no photo", () => {
    const repeat = withLarge + grid.linesBetween * grid.columns;
    expect(ALBUM_FIRST_PAGE % repeat).toBe(0);
    expect(ALBUM_NEXT_PAGE % repeat).toBe(0);
    const first = albumBlocks(ALBUM_FIRST_PAGE, grid);
    const more = albumBlocks(ALBUM_FIRST_PAGE + ALBUM_NEXT_PAGE, grid);
    expect(more.slice(0, first.length)).toEqual(first);
    const most = albumBlocks(ALBUM_FIRST_PAGE + 2 * ALBUM_NEXT_PAGE, grid);
    expect(most.slice(0, more.length)).toEqual(more);
  });
});

describe("albumBlocks", () => {
  it("draws what can't fill a block with a large photo as plain lines", () => {
    expect(albumBlocks(8, web)).toEqual([
      { start: 0, end: 6, large: null },
      { start: 6, end: 8, large: null },
    ]);
    expect(albumBlocks(23, web)).toEqual([
      { start: 0, end: 9, large: "left" },
      { start: 9, end: 15, large: null },
      { start: 15, end: 21, large: null },
      { start: 21, end: 23, large: null },
    ]);
    expect(albumBlocks(11, phone)).toEqual([
      { start: 0, end: 3, large: "left" },
      { start: 3, end: 6, large: null },
      { start: 6, end: 9, large: null },
      { start: 9, end: 11, large: null },
    ]);
  });

  it("starts at the side it is told, and changes nothing else", () => {
    for (const grid of [web, phone]) {
      const left = albumBlocks(60, grid);
      const right = albumBlocks(60, grid, "right");
      const other = { left: "right", right: "left" } as const;
      expect(right.find(({ large }) => large)?.large).toBe("right");
      expect(right).toEqual(
        left.map((block) => ({
          ...block,
          large: block.large && other[block.large],
        })),
      );
    }
  });

  it("is nothing for an album with nothing in it", () => {
    expect(albumBlocks(0, web)).toEqual([]);
  });
});

describe("firstLargeSide", () => {
  const album = (cover_photo_id: string | null, ...ids: string[]) =>
    firstLargeSide({
      cover_photo_id,
      photos: ids.map((id) => ({ id })) as PhotoAlbum["photos"],
    });

  it("keeps the cover from being drawn large twice: right when it is the first photo", () => {
    expect(album("p1", "p1", "p2")).toBe("right");
    const [block] = albumBlocks(9, web, album("p1", "p1", "p2"));
    expect(largePhotoAt(block!, web)).not.toBe(0);
  });

  it("is the left for any other cover, and with no album or nothing in it", () => {
    expect(album("p2", "p1", "p2")).toBe("left");
    expect(album(null)).toBe("left");
    expect(firstLargeSide(undefined)).toBe("left");
  });
});

describe("largePhotoAt", () => {
  it("is the first photo at the left, and the one that ends the first line at the right", () => {
    const at = (large: "left" | "right" | null) => ({
      start: 15,
      end: 24,
      large,
    });
    expect(largePhotoAt(at("left"), web)).toBe(15);
    // Four beside it on the first line, then it, then four under those.
    expect(largePhotoAt(at("right"), web)).toBe(19);
    expect(largePhotoAt({ start: 9, end: 12, large: "right" }, phone)).toBe(10);
  });

  it("is none in a plain line", () => {
    expect(largePhotoAt({ start: 9, end: 15, large: null }, web)).toBeNull();
  });
});

describe("albumBlockTops", () => {
  it("counts a large photo as two lines and what is between them", () => {
    const blocks = albumBlocks(24, web);
    expect(blocks.map(({ large }) => large)).toEqual(["left", null, "right"]);
    expect(albumBlockTops(blocks, 100, 6)).toEqual([0, 212, 318, 530]);
  });

  it("is only the grid's top for an album with nothing in it", () => {
    expect(albumBlockTops([], 100, 6)).toEqual([0]);
  });
});

describe("albumBlocksNear", () => {
  /** Twenty lines, 100 tall each. */
  const tops = Array.from({ length: 21 }, (_, line) => line * 100);
  const near = (y: number) => albumBlocksNear(tops, y, 300);

  it("draws what shows and a window more under it at the top", () => {
    expect(near(0)).toEqual({ from: 0, to: 6 });
  });

  it("draws a window more on both sides in the middle", () => {
    expect(near(1000)).toEqual({ from: 6, to: 16 });
  });

  it("draws to the last block, and none past it, at the bottom", () => {
    expect(near(1700)).toEqual({ from: 13, to: 20 });
  });

  it("holds at least one block, wherever the page is", () => {
    // The grid not reached yet, and a page scrolled past an album that got shorter.
    expect(near(-5000)).toEqual({ from: 0, to: 1 });
    expect(near(9000)).toEqual({ from: 19, to: 20 });
    for (const y of [-900, 0, 40, 900])
      expect(albumBlocksNear([0, 100], y, 300)).toEqual({ from: 0, to: 1 });
  });

  it("is nothing for an album with nothing in it", () => {
    expect(albumBlocksNear([0], 0, 300)).toEqual({ from: 0, to: 0 });
  });

  it("covers a window above and below what shows, over blocks of two heights", () => {
    const real = albumBlockTops(albumBlocks(400, phone), 120, 2);
    const foot = real.at(-1)!;
    for (let y = 0; y <= foot - 700; y += 37) {
      const { from, to } = albumBlocksNear(real, y, 700);
      expect(real[from]!).toBeLessThanOrEqual(Math.max(0, y - 700));
      expect(real[to]!).toBeGreaterThanOrEqual(Math.min(foot, y + 1400));
      // And no more than the block that crosses each edge.
      if (from > 0) expect(real[from + 1]!).toBeGreaterThanOrEqual(y - 700);
      expect(real[to - 1]!).toBeLessThan(y + 1400);
    }
  });
});

describe("albumWhen", () => {
  const now = new Date(2026, 10, 4, 9);
  const at = (month: number, day: number) =>
    new Date(2026, month - 1, day, 20).toISOString();

  it("says an album's first photo to its last", () => {
    expect(
      albumWhen(
        { first_posted_at: at(10, 10), last_posted_at: at(10, 12) },
        now,
      ),
    ).toBe("October 10 to 12");
  });

  it("says nothing for an album with no photo in it", () => {
    expect(
      albumWhen({ first_posted_at: null, last_posted_at: null }, now),
    ).toBeNull();
  });
});

describe("albumFaces", () => {
  const user_ids = ["u1", "u2", "u3", "u4", "u5", "u6"];

  it("shows the first few who added the most, and counts everyone else", () => {
    expect(albumFaces({ user_ids, count: 36 }, 4)).toEqual({
      ids: ["u1", "u2", "u3", "u4"],
      more: 32,
    });
    // More room than the API names people for.
    expect(albumFaces({ user_ids, count: 36 }, 10)).toEqual({
      ids: user_ids,
      more: 30,
    });
  });

  it("counts nobody when everyone is shown", () => {
    expect(albumFaces({ user_ids: ["u1", "u2"], count: 2 }, 4)).toEqual({
      ids: ["u1", "u2"],
      more: 0,
    });
    expect(albumFaces({ user_ids: [], count: 0 }, 4)).toEqual({
      ids: [],
      more: 0,
    });
  });
});

describe("a cover, held where it was dragged to", () => {
  it("is held in the middle until it is moved", () => {
    expect(coverPosition(null)).toEqual({ left: "50%", top: "50%" });
    expect(coverPosition(undefined)).toEqual({ left: "50%", top: "50%" });
    expect(coverPosition({ x: 0, y: 72 })).toEqual({ left: "0%", top: "72%" });
  });

  it("has room only the way the photo runs past its frame", () => {
    const frame = { width: 400, height: 200 };
    // A portrait photo fills the width and runs past above and below.
    expect(coverRoom({ width: 800, height: 1000 }, frame)).toEqual({
      width: 0,
      height: 300,
    });
    // A panorama fills the height and runs past at the sides.
    expect(coverRoom({ width: 1200, height: 400 }, frame)).toEqual({
      width: 200,
      height: 0,
    });
    expect(coverRoom({ width: 100, height: 50 }, frame)).toEqual({
      width: 0,
      height: 0,
    });
  });

  it("has no room in less than a point, or in a photo of no known size", () => {
    const frame = { width: 100, height: 100 };
    const none = { width: 0, height: 0 };
    expect(coverRoom({ width: 1000, height: 1009 }, frame)).toEqual(none);
    expect(coverRoom({ width: 1000, height: 1010 }, frame).height).toBeCloseTo(
      1,
    );
    expect(coverRoom({ width: 0, height: 0 }, frame)).toEqual(none);
    expect(coverRoom({ width: 1000, height: 0 }, frame)).toEqual(none);
  });

  it("is dragged the way it has room", () => {
    expect(coverDragAxis({ width: 0, height: 300 })).toBe("y");
    expect(coverDragAxis({ width: 200, height: 0 })).toBe("x");
    expect(coverDragAxis({ width: 0, height: 0 })).toBeNull();
  });

  it("follows the pointer, point for point", () => {
    const room = { width: 200, height: 300 };
    // How far the photo's top left is from its frame's.
    const offset = ({ x, y }: { x: number; y: number }) => ({
      x: (-room.width * x) / 100,
      y: (-room.height * y) / 100,
    });
    const from = { x: 40, y: 60 };
    const moved = { x: 24, y: -45 };
    const to = coverFocusAfterDrag({ from, moved, room });
    expect(offset(to).x - offset(from).x).toBeCloseTo(moved.x);
    expect(offset(to).y - offset(from).y).toBeCloseTo(moved.y);
    // Dragged down, what was above the frame comes into it.
    expect(
      coverFocusAfterDrag({
        from: COVER_MIDDLE,
        moved: { x: 0, y: 30 },
        room: { width: 0, height: 300 },
      }),
    ).toEqual({ x: 50, y: 40 });
  });

  it("stops at the photo's edges", () => {
    const room = { width: 200, height: 300 };
    const drag = (x: number, y: number) =>
      coverFocusAfterDrag({ from: COVER_MIDDLE, moved: { x, y }, room });
    expect(drag(500, 500)).toEqual({ x: 0, y: 0 });
    expect(drag(-500, -500)).toEqual({ x: 100, y: 100 });
  });

  it("doesn't move the way it has no room", () => {
    expect(
      coverFocusAfterDrag({
        from: { x: 30, y: 50 },
        moved: { x: 80, y: -30 },
        room: { width: 0, height: 300 },
      }),
    ).toEqual({ x: 30, y: 60 });
  });

  it("moves by a step without a drag, one way only, and stops at the edges", () => {
    expect(coverFocusAfterStep({ x: 30, y: 50 }, "y", 5)).toEqual({
      x: 30,
      y: 55,
    });
    expect(coverFocusAfterStep({ x: 30, y: 50 }, "x", -5)).toEqual({
      x: 25,
      y: 50,
    });
    expect(coverFocusAfterStep({ x: 30, y: 98 }, "y", 5).y).toBe(100);
    expect(coverFocusAfterStep({ x: 3, y: 50 }, "x", -5).x).toBe(0);
  });

  it("is sent in whole percents", () => {
    expect(wholeFocus({ x: 33.4, y: 66.5 })).toEqual({ x: 33, y: 67 });
  });
});
