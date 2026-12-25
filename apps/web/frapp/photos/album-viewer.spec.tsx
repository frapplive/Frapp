import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AlbumRead } from "@repo/hooks";
import { albumPhotos, openedAlbum } from "@/tests/photo-albums";
import { AlbumViewer } from "./album-viewer";

/**
 * An album's photos opened large: every one of them, read or not. The first
 * 90 of 120 have been read here.
 */
const COUNT = 120;
const fetchNextPage = vi.fn();
const onReadFailed = vi.fn();

function Harness({ from, read = 90 }: { from: number; read?: number }) {
  const [index, setIndex] = useState<number | null>(from);
  const more = read < COUNT;
  return (
    <AlbumViewer
      read={
        {
          data: openedAlbum({
            photos: albumPhotos(read),
            photo_count: COUNT,
            next_after: more ? "more" : null,
          }),
          hasNextPage: more,
          isFetchingNextPage: false,
          fetchNextPage,
        } as unknown as AlbumRead
      }
      count={COUNT}
      index={index}
      albumTitle="Spring formal"
      onIndex={setIndex}
      onClose={() => setIndex(null)}
      onReadFailed={onReadFailed}
    />
  );
}

const viewer = () => screen.getByRole("dialog", { name: "Spring formal" });
const photo = () => within(viewer()).queryByRole("img");

beforeEach(() => {
  fetchNextPage.mockReset().mockResolvedValue({ isFetchNextPageError: false });
  onReadFailed.mockReset();
});
afterEach(cleanup);

describe("an album's photos opened large", () => {
  it("steps back from the first to the last, read or not, and draws it once it is read", async () => {
    const view = render(<Harness from={0} />);
    expect(within(viewer()).getByText("1 of 120")).toBeInTheDocument();
    expect(fetchNextPage).not.toHaveBeenCalled();

    await userEvent.keyboard("{ArrowLeft}");
    expect(within(viewer()).getByText("120 of 120")).toBeInTheDocument();
    expect(fetchNextPage).toHaveBeenCalledOnce();
    // Nothing to draw or save until it is read.
    expect(photo()).toBeNull();
    expect(
      within(viewer()).queryByRole("link", { name: "Download" }),
    ).toBeNull();

    view.rerender(<Harness from={0} read={120} />);
    expect(photo()).toHaveAttribute("src", "https://storage.test/p120.jpg");
    expect(photo()).toHaveAttribute("alt", "Photo 120 of 120");
    expect(
      within(viewer()).getByRole("link", { name: "Download" }),
    ).toHaveAttribute("href", "https://storage.test/p120.jpg");

    await userEvent.keyboard("{ArrowRight}");
    expect(within(viewer()).getByText("1 of 120")).toBeInTheDocument();
  });

  it("reads the next page a few photos before the last one read", async () => {
    render(<Harness from={78} />);
    await userEvent.keyboard("{ArrowRight}");
    expect(within(viewer()).getByText("80 of 120")).toBeInTheDocument();
    expect(fetchNextPage).not.toHaveBeenCalled();
    await userEvent.keyboard("{ArrowRight}");
    expect(fetchNextPage).toHaveBeenCalledOnce();
  });

  it("says a page that couldn't be read", async () => {
    const error = new TypeError("Failed to fetch");
    fetchNextPage.mockResolvedValue({ isFetchNextPageError: true, error });
    render(<Harness from={0} />);
    await userEvent.keyboard("{ArrowLeft}");
    await waitFor(() => expect(onReadFailed).toHaveBeenCalledWith(error));
  });
});
