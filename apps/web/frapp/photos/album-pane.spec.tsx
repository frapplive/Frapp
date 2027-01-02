import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PhotoAlbum } from "@repo/hooks";
import { size } from "@repo/theme/tokens";
import { PHOTOS_COPY } from "@repo/validation";
import { setAddress } from "@/tests/address-search-params";
import { PAGE } from "@/tests/in-side-pane";
import { albumPhoto, openedAlbum } from "@/tests/photo-albums";

/**
 * An album as its page draws it (`spec/behavior/photos.md` § Screens): its
 * cover with its name, lock, count, dates and faces, and Change cover's two
 * steps. What `PhotosPage` does around it has its own spec.
 */
const state = vi.hoisted(() => ({
  read: {} as Record<string, unknown>,
  listed: undefined as { title: string } | undefined,
  update: vi.fn(),
  remove: vi.fn(),
  said: vi.fn(),
}));

// Where the album reads live, so the shared Change cover gets these too.
vi.mock("@repo/hooks/use-photo-albums", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-photo-albums")>()),
  usePhotoAlbum: () => state.read,
  useListedAlbum: () => state.listed,
  useUpdatePhotoAlbum: () => ({ mutateAsync: state.update, isPending: false }),
  useRemoveAlbumPhoto: () => ({ mutateAsync: state.remove }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => `Member ${id}`,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));
vi.mock("next/navigation", async () => ({
  useSearchParams: (await import("@/tests/address-search-params"))
    .useAddressSearchParams,
  usePathname: () => "/photos",
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.said),
}));

import { PaneFrameContext } from "../ui/pane-frame";
import { AlbumPane } from "./album-pane";

/** The pane's width: a cover is this by 400. */
const WIDE = 800;
const onGone = vi.fn();

/** As Photos draws it, on a page opened last, whose keys are its own. */
const pane = () => (
  <PaneFrameContext value={{ ...PAGE, top: true }}>
    <AlbumPane
      albumId="a"
      back={{ to: "Photos", onBack: vi.fn() }}
      onAdd={vi.fn()}
      onRename={vi.fn()}
      onDelete={vi.fn()}
      onGone={onGone}
    />
  </PaneFrameContext>
);

function open(extra: Partial<PhotoAlbum> = {}) {
  state.read = {
    ...state.read,
    data: openedAlbum({ can_edit: true, ...extra }),
  };
  onGone.mockReset();
  return render(pane());
}

const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => userEvent.click(button(name));
/** The album's own menu, or a photo's. */
const choose = async (from: string, row: string) => {
  await press(`More for ${from}`);
  await userEvent.click(screen.getByRole("menuitem", { name: row }));
};
const changeCover = () => choose("Spring formal", "Change cover");
const slider = () => screen.getByRole("slider", { name: "Drag to move" });
/** What the pane's body scrolls. */
const page = () => document.querySelector<HTMLElement>("[data-scroll-gutter]")!;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date("2026-11-30T12:00:00"),
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(WIDE);
  vi.spyOn(Element.prototype, "scrollTo").mockImplementation(function (
    this: Element,
    to?: number | ScrollToOptions,
  ) {
    if (typeof to === "object") this.scrollTop = to.top ?? 0;
  });
  // A press made here is no real pointer, which jsdom won't capture.
  vi.spyOn(Element.prototype, "setPointerCapture").mockReturnValue(undefined);
  state.update.mockReset().mockResolvedValue({});
  state.remove.mockReset().mockResolvedValue({});
  state.said.mockReset();
  state.listed = undefined;
  setAddress("/photos?album=a");
  state.read = {
    isPending: false,
    isError: false,
    error: null,
    isFetching: false,
    refetch: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("an album's cover and the words on it", () => {
  it("says how many photos it has and the days they are from", () => {
    open({
      first_posted_at: "2026-10-10T12:00:00",
      last_posted_at: "2026-10-12T12:00:00",
    });
    expect(screen.getByText("3 photos · October 10 to 12")).toBeInTheDocument();
  });

  it("counts every photo of an album not all read", () => {
    open({ photo_count: 2432, next_after: "more" });
    expect(screen.getByText(/^2,432 photos/)).toBeInTheDocument();
  });

  it("puts a lock by the name of one only a locked channel's people see", () => {
    open({ limited_to: { id: "c9", name: "exec" } });
    expect(
      button("Only people in exec").querySelector("[data-symbol=lock]"),
    ).not.toBeNull();
    cleanup();
    open();
    expect(
      screen.queryByRole("button", { name: /^Only people in/ }),
    ).toBeNull();
  });

  it("locks an empty one too, which has no cover for its name", () => {
    open({
      photos: [],
      cover: null,
      cover_photo_id: null,
      limited_to: { id: "c9", name: "exec" },
    });
    expect(button("Only people in exec")).toBeInTheDocument();
    expect(screen.queryByText(/photos · /)).toBeNull();
    expect(document.querySelector("img")).toBeNull();
  });

  it("shows six faces of who added them, and how many more", () => {
    const user_ids = ["u1", "u2", "u3", "u4", "u5", "u6"];
    open({ contributors: { user_ids, count: 36 } });
    const people = screen.getByRole("img", { name: "Photos from 36 people" });
    expect(
      within(people)
        .getAllByRole("img")
        .map((face) => face.getAttribute("aria-label")),
    ).toEqual(user_ids.map((id) => `Member ${id}`));
    expect(within(people).getByText("+30")).toBeInTheDocument();
  });

  it("has room for four of them in a narrow pane, and counts the rest", () => {
    open({
      contributors: {
        user_ids: ["u1", "u2", "u3", "u4", "u5", "u6"],
        count: 6,
      },
    });
    const people = screen.getByRole("img", { name: "Photos from 6 people" });
    const wideOnly = (node: Element) =>
      node.closest(".fr\\:\\@max-photos-wide\\:hidden") !== null;
    const faces = within(people).getAllByRole("img");
    expect(faces.map(wideOnly)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
    ]);
    // Wide, all six are there and there is nothing to count.
    expect(people.textContent?.match(/\+\d+/g)).toEqual(["+2"]);
    expect(within(people).getByText("+2")).toHaveClass("fr:hidden");
  });

  it("counts nobody past the faces it shows, and draws none for no one", () => {
    open({ contributors: { user_ids: ["u1"], count: 1 } });
    const people = screen.getByRole("img", { name: "Photos from 1 person" });
    expect(people).not.toHaveTextContent("+");
    cleanup();
    open({ contributors: { user_ids: [], count: 0 } });
    expect(screen.queryByRole("img", { name: /^Photos from/ })).toBeNull();
  });

  it("draws the cover at full size where it is held, over its smaller copy until it paints", () => {
    open({
      cover: {
        ...albumPhoto("cover"),
        preview_url: "https://storage.test/cover-small.jpg",
      },
      cover_focus: { x: 50, y: 20 },
    });
    const cover = document.querySelector<HTMLImageElement>(
      'img[src="https://storage.test/cover.jpg"]',
    )!;
    expect(cover.style.objectPosition).toBe("50% 20%");
    expect(cover.style.backgroundImage).toContain("cover-small.jpg");
    fireEvent.load(cover);
    expect(cover.style.backgroundImage).toBe("");
  });

  it("slides the cover up with the page, and leaves the dark behind the header", () => {
    open();
    const cover = document.querySelector("img")!.parentElement!;
    const behindHeader = cover.nextElementSibling as HTMLElement;
    expect(behindHeader.style.height).toBe(`${size.paneHeader * 2}px`);
    page().scrollTop = 120;
    fireEvent.scroll(page());
    expect(cover.style.transform).toBe("translateY(-120px)");
    expect(behindHeader.style.transform).toBe("");
  });
});

describe("an album not read yet", () => {
  it("holds its cover's place, with its name and its photos under it, so nothing moves when it is read", () => {
    Object.assign(state.read, { isPending: true, data: undefined });
    render(pane());
    const loading = screen.getByRole("status", {
      name: PHOTOS_COPY.loadingAlbum,
    });
    expect(loading).toHaveAttribute("aria-busy", "true");
    expect(document.querySelector(".fr\\:h-album-cover")).not.toBeNull();
    cleanup();
    // The cover's own place, once it is read.
    Object.assign(state.read, { isPending: false });
    open();
    expect(document.querySelector(".fr\\:h-album-cover")).not.toBeNull();
  });

  it("keeps the name Photos listed when it can't be read, and not when it is gone", () => {
    state.listed = { title: "Spring formal" };
    Object.assign(state.read, {
      isError: true,
      error: { statusCode: 500 },
      data: undefined,
    });
    render(pane());
    expect(
      screen.getByRole("heading", { name: "Spring formal" }),
    ).toBeInTheDocument();
    expect(screen.getByText(PHOTOS_COPY.albumLoadFailed)).toBeInTheDocument();
    cleanup();
    Object.assign(state.read, { error: { statusCode: 404 } });
    render(pane());
    expect(screen.queryByText("Spring formal")).toBeNull();
    expect(screen.getByText(PHOTOS_COPY.albumGone)).toBeInTheDocument();
  });
});

describe("an album read a page at a time", () => {
  const failed = new TypeError("Failed to fetch");
  const half = { photo_count: 2432, next_after: "more" };

  it("keeps the photos it has when the next ones can't be read, and says so", async () => {
    Object.assign(state.read, {
      isError: true,
      error: failed,
      hasNextPage: true,
      fetchNextPage: vi.fn(async () => ({
        isFetchNextPageError: true,
        error: failed,
      })),
    });
    open(half);
    await waitFor(() =>
      expect(state.said).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("Couldn't load more photos."),
        }),
      ),
    );
    expect(button("Photo 3 of 2,432")).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load this album")).toBeNull();
  });

  it("says once that it is gone when a next page is what finds out", async () => {
    const error = { statusCode: 404 };
    const fetchNextPage = vi.fn(async () => ({
      isFetchNextPageError: true,
      error,
    }));
    Object.assign(state.read, { hasNextPage: true, fetchNextPage });
    open(half);
    await waitFor(() => expect(fetchNextPage).toHaveBeenCalled());
    await fetchNextPage.mock.results[0]!.value;
    expect(state.said).not.toHaveBeenCalled();
  });

  it("is gone once any read of it 404s, with nothing left of what was there", () => {
    Object.assign(state.read, { isError: true, error: { statusCode: 404 } });
    open(half);
    expect(screen.getByText(PHOTOS_COPY.albumGone)).toBeInTheDocument();
    expect(onGone).toHaveBeenCalled();
    expect(document.querySelector("img")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Photo \d/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add photos" })).toBeNull();
  });

  it("keeps the photo that is open when one posted since moves it down", async () => {
    const view = open({
      photos: ["p1", "p2", "p3"].map((id) => albumPhoto(id)),
    });
    await press("Photo 2 of 3");
    const viewer = () => screen.getByRole("dialog", { name: "Spring formal" });
    const shown = () => within(viewer()).getByRole("img").getAttribute("src");
    const before = shown();
    expect(within(viewer()).getByText("2 of 3")).toBeInTheDocument();
    state.read = {
      ...state.read,
      data: openedAlbum({
        photos: ["new", "p1", "p2", "p3"].map((id) => albumPhoto(id)),
      }),
    };
    view.rerender(pane());
    expect(shown()).toBe(before);
    expect(within(viewer()).getByText("3 of 4")).toBeInTheDocument();
  });

  it("closes when the photo that is open has gone from the album", async () => {
    const view = open({
      photos: ["p1", "p2", "p3"].map((id) => albumPhoto(id)),
    });
    await press("Photo 2 of 3");
    state.read = {
      ...state.read,
      data: openedAlbum({ photos: ["p1", "p3"].map((id) => albumPhoto(id)) }),
    };
    view.rerender(pane());
    expect(screen.queryByRole("dialog", { name: "Spring formal" })).toBeNull();
    // By a step back, which lands a moment later.
    await waitFor(() => expect(window.location.search).toBe("?album=a"));
  });

  it("opens a photo among all of them", async () => {
    open(half);
    await press("Photo 3 of 2,432");
    expect(
      within(screen.getByRole("dialog", { name: "Spring formal" })).getByText(
        "3 of 2,432",
      ),
    ).toBeInTheDocument();
  });
});

describe("Change cover", () => {
  /** The photo that is up in the cover's place. */
  const up = () => within(slider()).getByAltText("") as HTMLImageElement;

  /** What the header says, which stays however far down the photos are. */
  const header = () => screen.getByRole("heading").textContent;
  const PICK = "Pick a photo for the cover.";

  it("asks for a photo in the header, with no photo menus to press", async () => {
    open();
    await changeCover();
    expect(header()).toBe(PICK);
    expect(
      screen.queryByRole("button", { name: "More for Photo 2 of 3" }),
    ).toBeNull();
    // Nothing to keep yet, so Cancel is alone.
    expect(screen.queryByRole("button", { name: "Make cover" })).toBeNull();
    await press("Cancel");
    expect(header()).toBe("Spring formal");
    expect(button("Add photos")).toBeInTheDocument();
  });

  it("has Cancel as its one way out until it is done, so no press drops the cover", async () => {
    open();
    const out = () =>
      screen
        .queryAllByRole("button", { name: /^(Back|Close|More for Spring)/ })
        .map((each) => each.getAttribute("aria-label"));
    expect(out()).toEqual(["Back to Photos", "More for Spring formal"]);
    await changeCover();
    expect(out()).toEqual([]);
    await press("Photo 3 of 3");
    expect(header()).toBe("Change cover");
    expect(out()).toEqual([]);
  });

  it("keeps the focus in the pane as each step takes away what was pressed", async () => {
    open();
    await changeCover();
    await waitFor(() => expect(button("Cancel")).toHaveFocus());
    await press("Photo 3 of 3");
    expect(slider()).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(button("Cancel")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(header()).toBe("Spring formal");
    expect(document.activeElement).toContainElement(button("Add photos"));
    expect(document.body).not.toHaveFocus();
  });

  it("steps back with Escape from a photo the cover's own shape too", async () => {
    open({ photos: [albumPhoto("p1", { height: 800 })] });
    await changeCover();
    await press("Photo 1 of 1");
    expect(screen.queryByRole("slider")).toBeNull();
    expect(button("Cancel")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(header()).toBe(PICK);
  });

  it("is offered with one photo, which can still be moved", async () => {
    open({ photos: [albumPhoto("p1")] });
    await changeCover();
    await press("Photo 1 of 1");
    expect(slider()).toHaveFocus();
  });

  it("brings the photo picked up in the cover's place at the page's top, and opens no viewer", async () => {
    open();
    await changeCover();
    page().scrollTop = 900;
    await press("Photo 3 of 3");
    expect(up()).toHaveAttribute("src", "https://storage.test/p3.jpg");
    expect(page().scrollTop).toBe(0);
    expect(slider()).toHaveFocus();
    expect(slider()).toHaveAttribute("aria-valuenow", "50");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(state.update).not.toHaveBeenCalled();
  });

  it("holds the page under it still while it is dragged", async () => {
    open();
    await changeCover();
    expect(page()).not.toHaveAttribute("inert");
    await press("Photo 3 of 3");
    expect(page()).toHaveAttribute("inert");
  });

  it("makes the cover the photo and the part of it dragged to, in whole percents", async () => {
    // 800 by 550 in the cover's 400: 150 to drag it up and down in.
    open({
      photos: [albumPhoto("p1"), albumPhoto("p2", { height: 1100 })],
    });
    await changeCover();
    await press("Photo 2 of 2");
    fireEvent.pointerDown(slider(), { button: 0, clientX: 300, clientY: 200 });
    fireEvent.pointerMove(slider(), { clientX: 340, clientY: 210 });
    fireEvent.pointerUp(slider(), { clientX: 340, clientY: 210 });
    expect(slider()).toHaveAttribute("aria-valuenow", "43");
    await press("Make cover");
    expect(state.update).toHaveBeenCalledExactlyOnceWith({
      id: "a",
      cover_photo_id: "p2",
      cover_focus: { x: 50, y: 43 },
    });
    await waitFor(() => expect(screen.queryByRole("slider")).toBeNull());
    expect(button("Add photos")).toBeInTheDocument();
  });

  it.each([
    ["Cancel", () => press("Cancel")],
    ["Escape", () => userEvent.keyboard("{Escape}")],
  ])(
    "goes back to the pick with %s, where the page was",
    async (_way, goBack) => {
      open();
      await changeCover();
      page().scrollTop = 900;
      await press("Photo 3 of 3");
      await goBack();
      expect(screen.queryByRole("slider")).toBeNull();
      expect(header()).toBe(PICK);
      expect(page().scrollTop).toBe(900);
      expect(state.update).not.toHaveBeenCalled();
    },
  );

  it("starts at the drag from a photo's own Make cover, and goes back to the album", async () => {
    open();
    page().scrollTop = 640;
    await choose("Photo 2 of 3", "Make cover");
    expect(up()).toHaveAttribute("src", "https://storage.test/p2.jpg");
    await press("Cancel");
    expect(screen.queryByRole("slider")).toBeNull();
    expect(header()).toBe("Spring formal");
    expect(page().scrollTop).toBe(640);
    expect(button("Add photos")).toBeInTheDocument();
  });

  it("starts the cover there is where it is held, and any other photo at its middle", async () => {
    open({ cover_focus: { x: 50, y: 20 } });
    await changeCover();
    await press("Photo 1 of 3");
    expect(slider()).toHaveAttribute("aria-valuenow", "20");
    expect(up().style.objectPosition).toBe("50% 20%");
    await press("Cancel");
    await press("Photo 2 of 3");
    expect(slider()).toHaveAttribute("aria-valuenow", "50");
  });

  it("keeps the photo up where it was moved to when the write fails, and says so", async () => {
    state.update.mockRejectedValue(new TypeError("Failed to fetch"));
    open();
    await changeCover();
    await press("Photo 3 of 3");
    await userEvent.keyboard("{ArrowDown}");
    await press("Make cover");
    await waitFor(() =>
      expect(state.said).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("Couldn't change the cover."),
        }),
      ),
    );
    expect(up()).toHaveAttribute("src", "https://storage.test/p3.jpg");
    expect(slider()).toHaveAttribute("aria-valuenow", "45");
    expect(button("Make cover")).toBeInTheDocument();
  });
});
