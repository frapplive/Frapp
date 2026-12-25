import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AlbumPhoto, AlbumRead } from "@repo/hooks";
import { albumPhotos, openedAlbum } from "@/tests/photo-albums";
import { AlbumGrid } from "./album-grid";

/**
 * An album's photos, only those near the window drawn. jsdom lays nothing
 * out, so the grid is said to be `box.wide` across in a window 600 tall that
 * is `box.at` down it. At 822 a photo is 132 and a line 138 with its gap, so
 * 15 photos, a run of the pattern, are three lines and `RUN` tall.
 */
const box = { wide: 822, at: 0 };
const RUN = 3 * 138;
/** 2,000 photos: 133 runs, then a line of five. */
const TALL = 133 * RUN + 138;
const fetchNextPage = vi.fn();
const onReadFailed = vi.fn();
const cell = vi.fn(
  (photo: AlbumPhoto, index: number, roomClass: string | undefined) => (
    <li className={roomClass} data-place={index + 1}>
      {photo.id}
    </li>
  ),
);

beforeEach(() => {
  box.wide = 822;
  box.at = 0;
  fetchNextPage.mockReset().mockResolvedValue({ isFetchNextPageError: false });
  onReadFailed.mockReset();
  cell.mockClear();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly tell: (entries: unknown[]) => void) {}
      observe() {
        if (box.wide > 0) this.tell([{ contentRect: { width: box.wide } }]);
      }
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      return new DOMRect(0, this.tagName === "UL" ? -box.at : 0, box.wide, 600);
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Harness({
  count,
  read,
  reading = false,
  cover = "elsewhere",
}: {
  count: number;
  /** How many of them have been read. */
  read: number;
  reading?: boolean;
  /** The photo that is the album's cover. */
  cover?: string;
}) {
  const scroller = useRef<HTMLDivElement | null>(null);
  const more = read < count;
  return (
    <div ref={scroller} data-testid="page">
      <AlbumGrid
        scroller={scroller}
        read={
          {
            data: openedAlbum({
              photos: albumPhotos(read),
              photo_count: count,
              cover_photo_id: cover,
              next_after: more ? "more" : null,
            }),
            hasNextPage: more,
            isFetchingNextPage: reading,
            fetchNextPage,
          } as unknown as AlbumRead
        }
        count={count}
        onReadFailed={onReadFailed}
      >
        {cell}
      </AlbumGrid>
    </div>
  );
}

const places = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, step) => from + step);
const list = () => screen.getByRole("list");
const drawn = () =>
  screen.queryAllByRole("listitem").map((cell) => Number(cell.dataset.place));
/** The places of those drawn across two. */
const large = () =>
  screen
    .getAllByRole("listitem")
    .filter((cell) => cell.classList.contains("fr:col-span-2"))
    .map((cell) => Number(cell.dataset.place));
/** The squares of photos still to be read, which a screen reader skips. */
const grey = () => list().querySelectorAll('li[aria-hidden="true"]');
const scrollTo = (at: number) => {
  box.at = at;
  fireEvent.scroll(screen.getByTestId("page"));
};
/** How tall the lines that aren't drawn are. */
const room = () => ({
  above: parseFloat(list().style.paddingTop),
  below: parseFloat(list().style.paddingBottom),
});

describe("an album's grid", () => {
  it("draws only the photos near the window of an album of 2,000, and keeps its whole length", () => {
    render(<Harness count={2000} read={2000} />);
    // The window, and as much again under it.
    expect(drawn()).toEqual(places(1, 45));
    expect(room()).toEqual({ above: 0, below: TALL - 3 * RUN });

    // Photo 991 at the window's top, and as much again over it too.
    scrollTo(66 * RUN);
    expect(drawn()).toEqual(places(961, 1035));
    expect(room()).toEqual({ above: 64 * RUN, below: TALL - 69 * RUN });

    scrollTo(TALL - 600);
    expect(drawn().at(-1)).toBe(2000);
    expect(room().below).toBe(0);
  });

  it("draws only the photos a scroll brings in, and leaves those already there alone", () => {
    render(<Harness count={2000} read={2000} />);
    expect(drawn()).toEqual(places(1, 45));
    cell.mockClear();
    scrollTo(RUN);
    expect(drawn()).toEqual(places(1, 60));
    expect(cell.mock.calls.map(([, index]) => index + 1)).toEqual(
      places(46, 60),
    );
  });

  it("draws a grey square for each photo not read yet", () => {
    const view = render(<Harness count={2000} read={30} />);
    expect(drawn()).toEqual(places(1, 30));
    expect(grey()).toHaveLength(15);
    view.rerender(<Harness count={2000} read={90} />);
    expect(drawn()).toEqual(places(1, 45));
    expect(grey()).toHaveLength(0);
  });

  it("reads the next page as its photos come near, one page at a time", () => {
    const view = render(<Harness count={2000} read={90} />);
    scrollTo(1000);
    // Photo 84 is the last one near.
    expect(fetchNextPage).not.toHaveBeenCalled();
    scrollTo(1400);
    expect(fetchNextPage).toHaveBeenCalledOnce();
    // Further on while that page is out, it isn't asked for again.
    view.rerender(<Harness count={2000} read={90} reading />);
    scrollTo(40 * RUN);
    expect(fetchNextPage).toHaveBeenCalledOnce();
    // It lands short of where the member is by now: the one after it.
    view.rerender(<Harness count={2000} read={540} />);
    expect(fetchNextPage).toHaveBeenCalledTimes(2);
  });

  it("says a page that couldn't be read, and asks again only as the member goes on", async () => {
    const error = new TypeError("Failed to fetch");
    fetchNextPage.mockResolvedValue({ isFetchNextPageError: true, error });
    render(<Harness count={2000} read={90} />);
    scrollTo(1400);
    await waitFor(() => expect(onReadFailed).toHaveBeenCalledWith(error));
    expect(fetchNextPage).toHaveBeenCalledOnce();
    scrollTo(2400);
    expect(fetchNextPage).toHaveBeenCalledTimes(2);
  });

  it("draws one large every few, on one side and then the other", () => {
    render(<Harness count={45} read={45} />);
    expect(list()).toHaveClass("fr:grid-cols-6");
    expect(large()).toEqual([1, 20, 31]);
  });

  it("leaves the first photo small when it is the cover over them", () => {
    render(<Harness count={45} read={45} cover="p1" />);
    expect(large()).toEqual([5, 16, 35]);
  });

  it("draws three to a line in a narrow pane, as the phone does", () => {
    box.wide = 400;
    render(<Harness count={45} read={45} />);
    expect(list()).toHaveClass("fr:grid-cols-3");
    expect(list()).not.toHaveClass("fr:grid-cols-6");
  });

  it("draws a window of them before it is measured, and holds no room it can't know", () => {
    box.wide = 0;
    render(<Harness count={2000} read={2000} />);
    expect(drawn()).toHaveLength(60);
    expect(list().style.paddingTop).toBe("");
  });
});
