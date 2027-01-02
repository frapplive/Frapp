import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { timing } from "@repo/theme/tokens";
import {
  CONTROL_WORDS,
  MESSAGE_WORDS,
  PHOTO_LOAD_FAILED,
} from "@repo/validation";
import {
  type PhotoAction,
  PhotoViewer,
  swipeStep,
  type WebViewerPhoto,
} from "@repo/ui/web/photo-viewer";

import { Link, useRouter } from "@repo/ui/web/page-move";
import { goBack, goForward, inShell } from "@/tests/in-shell";
import { showPlace } from "../shell/screen-history";

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));

/**
 * Photos opened large on web (#8280): a click off the photo closes, a click
 * on it zooms, Escape fits a zoomed photo before it closes, the "..." holds
 * the photo's other actions, and the controls rest once the mouse does.
 */
const PHOTOS: WebViewerPhoto[] = [
  { id: "a", original: "https://signed.test/a", label: "Photo A" },
  { id: "b", original: "https://signed.test/b", label: "Photo B" },
];

function Harness({
  photos = PHOTOS,
  actions,
  onClose = vi.fn(),
  refresh,
}: {
  photos?: WebViewerPhoto[];
  refresh?: (id: string) => Promise<string | null>;
  actions?: PhotoAction[];
  onClose?: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>("a");
  return (
    <>
      <button type="button" data-tile="a" onClick={() => setOpenId("a")}>
        Tile A
      </button>
      <PhotoViewer
        photos={photos}
        openId={openId}
        onShow={setOpenId}
        onClose={() => {
          setOpenId(null);
          onClose();
        }}
        label="Spring formal"
        title="Spring formal"
        actions={actions}
        refresh={refresh}
        tileAttribute="data-tile"
      />
    </>
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("swipeStep", () => {
  it("steps left to the next photo and right to the one before", () => {
    expect(swipeStep({ x: 200, y: 0 }, { x: 100, y: 10 })).toBe(1);
    expect(swipeStep({ x: 100, y: 0 }, { x: 200, y: 10 })).toBe(-1);
    // A tap, or a mostly vertical move, is no step.
    expect(swipeStep({ x: 100, y: 0 }, { x: 110, y: 0 })).toBeNull();
    expect(swipeStep({ x: 100, y: 0 }, { x: 160, y: 200 })).toBeNull();
  });
});

describe("a photo large over a page", () => {
  const tile = () => screen.getByRole("button", { name: "Tile A" });
  const photo = () => screen.queryByRole("dialog");
  const closed = () => waitFor(() => expect(photo()).toBeNull());
  /** A file, opened from the page before it, with a photo on it. */
  const openPhoto = async (viewer: ReactNode = <Page />) => {
    inShell({
      at: "/documents",
      draw: ({ address }) =>
        address.includes("document=") ? (
          viewer
        ) : (
          <>
            <p>At {address}</p>
            <Link href="/documents?document=d1">The file</Link>
          </>
        ),
    });
    await userEvent.click(screen.getByRole("link"));
    await userEvent.click(tile());
    expect(photo()).toBeInTheDocument();
  };
  const atFile = () => expect(window.location.search).toBe("?document=d1");

  function Page({ addressed }: { addressed?: boolean }) {
    const [openId, setOpenId] = useState<string | null>(null);
    const router = useRouter();
    return (
      <>
        <button type="button" data-tile="a" onClick={() => setOpenId("a")}>
          Tile A
        </button>
        <PhotoViewer
          photos={PHOTOS}
          openId={openId}
          onShow={setOpenId}
          onClose={() => setOpenId(null)}
          title="Spring formal"
          addressed={addressed}
          actions={[
            {
              symbol: "goTo",
              label: "Go to message",
              leaves: true,
              onPress: () => router.push("/events"),
            },
          ]}
          tileAttribute="data-tile"
        />
      </>
    );
  }

  it("closes on Back, and leaves the page as it is", async () => {
    await openPhoto();
    await goBack();
    await closed();
    atFile();
    expect(tile()).toBeInTheDocument();
    await goBack();
    expect(window.location.search).toBe("");
  });

  it.each([
    ["Escape", () => userEvent.keyboard("{Escape}")],
    [
      "its close",
      () =>
        userEvent.click(
          screen.getByRole("button", { name: CONTROL_WORDS.close }),
        ),
    ],
  ])("leaves no step behind when it is closed by %s", async (_by, close) => {
    await openPhoto();
    await close();
    await closed();
    await waitFor(() =>
      expect(window.history.state).not.toHaveProperty("frappLarge"),
    );
    atFile();
    await goBack();
    expect(window.location.search).toBe("");
  });

  it("isn't opened again by Forward, which adds no step", async () => {
    await openPhoto();
    await goBack();
    await closed();
    await goForward();
    await waitFor(() =>
      expect(window.history.state).not.toHaveProperty("frappLarge"),
    );
    atFile();
    expect(photo()).toBeNull();
  });

  it("gives its step to what is opened from it", async () => {
    await openPhoto();
    await userEvent.click(
      screen.getByRole("button", { name: MESSAGE_WORDS.photoMore }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Go to message" }),
    );
    await waitFor(() => expect(window.location.pathname).toBe("/events"));
    expect(photo()).toBeNull();
    await goBack();
    expect(window.location.pathname).toBe("/documents");
    atFile();
  });

  it("closes when something else opens, as a notice does", async () => {
    await openPhoto();
    act(() => showPlace("/events"));
    await closed();
    expect(window.location.pathname).toBe("/events");
    await goBack();
    atFile();
  });

  it("adds no step where the address names the photo", async () => {
    await openPhoto(<Page addressed />);
    expect(window.history.state).not.toHaveProperty("frappLarge");
  });
});

describe("PhotoViewer", () => {
  it("closes on a click in the dark around the photo, not on the photo", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Harness onClose={onClose} />);
    const dialog = screen.getByRole("dialog", { name: "Spring formal" });

    await user.click(within(dialog).getByRole("img", { name: "Photo A" }));
    expect(onClose).not.toHaveBeenCalled();

    await user.click(within(dialog).getByTestId("photo-viewer-stage"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("doesn't close at the end of a swipe in the dark, and steps", () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const stage = screen.getByTestId("photo-viewer-stage");
    fireEvent.pointerDown(stage, { clientX: 300, clientY: 100 });
    fireEvent.pointerMove(stage, { clientX: 150, clientY: 110 });
    fireEvent.pointerUp(stage, { clientX: 150, clientY: 110 });
    fireEvent.click(stage, { clientX: 150, clientY: 110 });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("img", { name: "Photo B" })).toBeTruthy();
  });

  it("zooms on a click on the photo, and Escape fits it before it closes", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Harness onClose={onClose} />);
    const photo = screen.getByRole("img", { name: "Photo A" });

    await user.click(photo);
    expect(photo.style.transform).toContain("scale(2.5)");
    expect(
      screen.getByRole("button", { name: CONTROL_WORDS.zoomOut }),
    ).toBeTruthy();
    // Zoomed, the sides pan rather than step.
    expect(
      screen.queryByRole("button", { name: MESSAGE_WORDS.nextPhoto }),
    ).toBeNull();

    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(photo.style.transform).toContain("scale(1)");
    expect(
      screen.queryByRole("button", { name: CONTROL_WORDS.zoomOut }),
    ).toBeNull();

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("zooms with + and −, no further than its most, and 0 fits it", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const photo = screen.getByRole("img", { name: "Photo A" });

    await user.keyboard("+");
    expect(photo.style.transform).toContain("scale(1.5)");
    await user.keyboard("++++");
    expect(photo.style.transform).toContain("scale(4)");
    expect(
      screen.getByRole("button", { name: CONTROL_WORDS.zoomIn }),
    ).toBeDisabled();
    await user.keyboard("-");
    expect(photo.style.transform).not.toContain("scale(4)");
    await user.keyboard("0");
    expect(photo.style.transform).toContain("scale(1)");
  });

  it("opens each photo fitted", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.keyboard("+");
    await user.keyboard("{ArrowRight}");
    expect(
      screen.getByRole("img", { name: "Photo B" }).style.transform,
    ).toContain("scale(1)");
  });

  it('runs a "..." row once it has closed and given the focus back', async () => {
    const tile = () => screen.getByRole("button", { name: "Tile A" });
    const focusAtRun: (Element | null)[] = [];
    const reply = vi.fn(() => focusAtRun.push(document.activeElement));
    const user = userEvent.setup();
    render(
      <Harness
        actions={[
          { label: "Reply", symbol: "reply", leaves: true, onPress: reply },
        ]}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: MESSAGE_WORDS.photoMore }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Reply" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    // It runs as the viewer gives the focus back, however long that takes.
    await waitFor(() => expect(reply).toHaveBeenCalledTimes(1));
    // The row moves the focus on from there (Reply, to the composer).
    expect(focusAtRun[0]).toBe(tile());
  });

  it("counts a press that moved as a drag, not a click on the photo", () => {
    render(<Harness />);
    const stage = screen.getByTestId("photo-viewer-stage");
    const photo = screen.getByRole("img", { name: "Photo A" });
    fireEvent.pointerDown(photo, { clientX: 300, clientY: 100 });
    fireEvent.pointerMove(photo, { clientX: 300, clientY: 160 });
    fireEvent.pointerUp(photo, { clientX: 300, clientY: 160 });
    fireEvent.click(photo, { clientX: 300, clientY: 160 });
    expect(photo.style.transform).toContain("scale(1)");
    expect(stage).toBeTruthy();
  });

  it("steps once for a swipe that starts on a side's button", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const next = screen.getByRole("button", { name: MESSAGE_WORDS.nextPhoto });
    fireEvent.pointerDown(next, { clientX: 1200, clientY: 300 });
    fireEvent.pointerUp(next, { clientX: 1100, clientY: 300 });
    await user.click(next);
    expect(screen.getByRole("img", { name: "Photo B" })).toBeTruthy();
  });

  it("leaves Ctrl with + and 0 to the browser's own zoom", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const photo = screen.getByRole("img", { name: "Photo A" });
    await user.keyboard("{Control>}+{/Control}");
    expect(photo.style.transform).toContain("scale(1)");
  });

  it("opens fitted again after closing zoomed", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("img", { name: "Photo A" }));
    await user.click(screen.getByRole("button", { name: CONTROL_WORDS.close }));
    await user.click(screen.getByRole("button", { name: "Tile A" }));
    expect(
      screen.getByRole("img", { name: "Photo A" }).style.transform,
    ).toContain("scale(1)");
  });

  it("doesn't close on the zoom pill around its buttons", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Harness onClose={onClose} />);
    await user.click(screen.getByRole("img", { name: "Photo A" }));
    const pill = screen
      .getByRole("button", { name: CONTROL_WORDS.zoomOut })
      .closest("[data-viewer-chrome]")!;
    await user.click(pill);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('draws no "..." with nothing in it', () => {
    render(<Harness />);
    expect(
      screen.queryByRole("button", { name: MESSAGE_WORDS.photoMore }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: CONTROL_WORDS.close }),
    ).toBeTruthy();
  });

  it("rests its controls once the mouse rests, and a move brings them back", () => {
    vi.useFakeTimers();
    render(<Harness />);
    const stage = screen.getByTestId("photo-viewer-stage");
    const bar = screen
      .getByRole("button", { name: CONTROL_WORDS.close })
      .closest("header")!;

    fireEvent.pointerMove(stage, { pointerType: "mouse", clientX: 10 });
    act(() => vi.advanceTimersByTime(timing.viewerControlsRest));
    expect(bar.className).toContain("fr:opacity-hidden");

    fireEvent.pointerMove(stage, { pointerType: "mouse", clientX: 20 });
    expect(bar.className).not.toContain("fr:opacity-hidden");

    // A touch never rests them: there is no hover to bring them back.
    fireEvent.pointerMove(stage, { pointerType: "touch", clientX: 30 });
    act(() => vi.advanceTimersByTime(timing.viewerControlsRest));
    expect(bar.className).not.toContain("fr:opacity-hidden");
  });

  it("says a photo couldn't load, and tries it again with a fresh link", () => {
    const { rerender } = render(<Harness />);
    fireEvent.error(screen.getByRole("img", { name: "Photo A" }));
    expect(screen.queryByRole("img", { name: "Photo A" })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(PHOTO_LOAD_FAILED);
    rerender(
      <Harness
        photos={[{ ...PHOTOS[0]!, original: "https://signed.test/a2" }]}
      />,
    );
    expect(
      screen.getByRole("img", { name: "Photo A" }).getAttribute("src"),
    ).toBe("https://signed.test/a2");
  });

  it("tries a photo that couldn't load again once stepped away from", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    fireEvent.error(screen.getByRole("img", { name: "Photo A" }));
    await user.keyboard("{ArrowRight}");
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("img", { name: "Photo A" })).toBeTruthy();
  });

  it("tries a photo that couldn't load again once reopened", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    fireEvent.error(screen.getByRole("img", { name: "Photo A" }));
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Tile A" }));
    expect(screen.getByRole("img", { name: "Photo A" })).toBeTruthy();
  });

  it("says a photo whose link couldn't be read didn't load", () => {
    render(
      <Harness photos={[{ ...PHOTOS[0]!, original: null, broken: true }]} />,
    );
    expect(screen.getByRole("status").textContent).toBe(PHOTO_LOAD_FAILED);
  });

  it("doesn't zoom a photo that isn't there", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    fireEvent.error(screen.getByRole("img", { name: "Photo A" }));
    await user.keyboard("+");
    fireEvent.wheel(screen.getByTestId("photo-viewer-stage"), {
      ctrlKey: true,
      deltaY: -100,
    });
    expect(
      screen.queryByRole("button", { name: CONTROL_WORDS.zoomOut }),
    ).toBeNull();
    // Nothing held back either: the first Escape closes.
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks for a fresh link once when a photo fails", async () => {
    const refresh = vi.fn(async () => "https://signed.test/a2");
    const { rerender } = render(<Harness refresh={refresh} />);
    const image = () => screen.queryByRole("img", { name: "Photo A" });
    fireEvent.error(image()!);
    expect(refresh).toHaveBeenCalledWith("a");
    rerender(
      <Harness
        refresh={refresh}
        photos={[{ ...PHOTOS[0]!, original: "https://signed.test/a2" }]}
      />,
    );
    expect(image()!.getAttribute("src")).toBe("https://signed.test/a2");
    fireEvent.error(image()!);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe(PHOTO_LOAD_FAILED);
  });

  it("says a photo couldn't load when there is no fresh link", async () => {
    render(<Harness refresh={async () => null} />);
    fireEvent.error(screen.getByRole("img", { name: "Photo A" }));
    expect((await screen.findByRole("status")).textContent).toBe(
      PHOTO_LOAD_FAILED,
    );
  });

  describe("zoomed, on a stage and a photo of 400", () => {
    /** The photo's `transform`, and the ways to move over it. */
    function drawZoomable() {
      render(<Harness />);
      const stage = screen.getByTestId("photo-viewer-stage");
      const photo = screen.getByRole("img", { name: "Photo A" });
      stage.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400);
      for (const [element, names] of [
        [stage, ["clientWidth", "clientHeight"]],
        [photo, ["offsetWidth", "offsetHeight"]],
      ] as const) {
        for (const name of names) {
          Object.defineProperty(element, name, { value: 400 });
        }
      }
      return {
        stage,
        photo,
        seen: () => photo.style.transform,
        move: (pointerType: string, clientX: number, clientY: number) =>
          fireEvent.pointerMove(stage, { pointerType, clientX, clientY }),
      };
    }

    it("shows the part the mouse is at, and + and − keep it there", () => {
      const { photo, seen, move } = drawZoomable();
      fireEvent.click(photo, { clientX: 100, clientY: 100 });
      expect(seen()).toBe("translate(150px, 150px) scale(2.5)");
      move("mouse", 300, 200);
      expect(seen()).toBe("translate(-150px) scale(2.5)");
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "+" });
      const zoomed = seen();
      expect(zoomed).toBe("translate(-275px) scale(3.75)");
      move("mouse", 300, 200);
      expect(seen()).toBe(zoomed);
    });

    it("pinches in at the pointer, and back out to fitted", () => {
      const { stage, seen } = drawZoomable();
      const pinch = (deltaY: number) =>
        fireEvent.wheel(stage, {
          ctrlKey: true,
          deltaY,
          clientX: 400,
          clientY: 200,
        });
      pinch(-1000);
      expect(seen()).toBe("translate(-600px) scale(4)");
      pinch(1000);
      expect(seen()).toBe("translate(0px) scale(1)");
    });

    it("follows a finger, no further than its edge", () => {
      const { stage, photo, seen, move } = drawZoomable();
      fireEvent.click(photo, { clientX: 200, clientY: 200 });
      fireEvent.pointerDown(stage, { clientX: 200, clientY: 200 });
      move("touch", 240, 190);
      expect(seen()).toBe("translate(40px, -10px) scale(2.5)");
      move("touch", 1200, 190);
      expect(seen()).toBe("translate(300px, -10px) scale(2.5)");
    });

    it("fits as the window changes size", () => {
      const { photo, seen } = drawZoomable();
      fireEvent.click(photo, { clientX: 100, clientY: 100 });
      fireEvent(window, new Event("resize"));
      expect(seen()).toBe("translate(0px) scale(1)");
    });
  });

  it("closes when the photo it was showing has gone", () => {
    const onClose = vi.fn();
    const { rerender } = render(<Harness onClose={onClose} />);
    rerender(<Harness onClose={onClose} photos={[PHOTOS[1]!]} />);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  describe("a video", () => {
    const VIDEOS = [
      { id: "a", original: "https://signed.test/a", label: "Photo A" },
      {
        id: "v",
        original: "https://signed.test/v1",
        label: "Clip.mov",
        preview: "https://signed.test/v-poster",
        video: true,
      },
    ];
    function VideoHarness({
      start,
      refresh,
    }: {
      start: number;
      refresh?: (id: string) => Promise<string | null>;
    }) {
      const [openId, setOpenId] = useState<string | null>(VIDEOS[start]!.id);
      return (
        <PhotoViewer
          photos={VIDEOS}
          openId={openId}
          onShow={setOpenId}
          onClose={() => setOpenId(null)}
          label="Clip"
          title="Clip"
          tileAttribute="data-tile"
          refresh={refresh}
        />
      );
    }
    const playerOf = () =>
      screen.getByLabelText("Clip.mov") as HTMLVideoElement;

    it("plays by itself when its Play opened the viewer, with the browser's controls", () => {
      render(<VideoHarness start={1} />);
      const player = playerOf();
      expect(player.tagName).toBe("VIDEO");
      expect(player.controls).toBe(true);
      expect(player.autoplay).toBe(true);
      expect(player.getAttribute("poster")).toBe(
        "https://signed.test/v-poster",
      );
    });

    it("waits for its play button, loading nothing, when stepped to", () => {
      render(<VideoHarness start={0} />);
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "ArrowRight" });
      const player = playerOf();
      expect(player.autoplay).toBe(false);
      expect(player.getAttribute("preload")).toBe("none");
    });

    it("plays and pauses on Space, mutes on M, and doesn't zoom", () => {
      const play = vi
        .spyOn(HTMLMediaElement.prototype, "play")
        .mockResolvedValue(undefined);
      const pause = vi
        .spyOn(HTMLMediaElement.prototype, "pause")
        .mockImplementation(() => {});
      render(<VideoHarness start={1} />);
      const dialog = screen.getByRole("dialog");
      fireEvent.keyDown(dialog, { key: " " });
      expect(play).toHaveBeenCalledTimes(1);
      fireEvent.keyDown(dialog, { key: "m" });
      expect(playerOf().muted).toBe(true);
      fireEvent.keyDown(dialog, { key: "+" });
      expect(
        screen.queryByRole("button", { name: CONTROL_WORDS.zoomOut }),
      ).toBeNull();
      play.mockRestore();
      pause.mockRestore();
    });

    it("doesn't step on a drag along its own controls", () => {
      render(<VideoHarness start={1} />);
      const player = playerOf();
      fireEvent.pointerDown(player, { clientX: 400, clientY: 300 });
      fireEvent.pointerMove(player, { clientX: 200, clientY: 300 });
      fireEvent.pointerUp(player, { clientX: 200, clientY: 300 });
      expect(playerOf()).toBeDefined();
    });

    it("leaves the arrows on its focused player to the player", () => {
      render(<VideoHarness start={1} />);
      fireEvent.keyDown(playerOf(), { key: "ArrowRight" });
      expect(playerOf()).toBeDefined();
      expect(screen.queryByRole("img", { name: "Photo A" })).toBeNull();
    });

    it("waits for its play button when stepped back to, though it opened the viewer", () => {
      render(<VideoHarness start={1} />);
      const dialog = screen.getByRole("dialog");
      fireEvent.keyDown(dialog, { key: "ArrowRight" });
      fireEvent.keyDown(dialog, { key: "ArrowLeft" });
      expect(playerOf().autoplay).toBe(false);
      expect(playerOf().getAttribute("preload")).toBe("none");
    });

    it("goes on playing from a fresh link, even one stepped to", async () => {
      const play = vi
        .spyOn(HTMLMediaElement.prototype, "play")
        .mockResolvedValue(undefined);
      const refresh = vi
        .fn<(id: string) => Promise<string | null>>()
        .mockResolvedValue("https://signed.test/v2");
      render(<VideoHarness start={0} refresh={refresh} />);
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "ArrowRight" });
      await act(async () => {
        fireEvent.error(playerOf());
      });
      expect(playerOf().getAttribute("src")).toBe("https://signed.test/v2");
      expect(play).toHaveBeenCalled();
      play.mockRestore();
    });

    it("goes on from a fresh link once when it fails, then says it can't play", async () => {
      const refresh = vi
        .fn<(id: string) => Promise<string | null>>()
        .mockResolvedValue("https://signed.test/v2");
      render(<VideoHarness start={1} refresh={refresh} />);
      await act(async () => {
        fireEvent.error(playerOf());
      });
      expect(refresh).toHaveBeenCalledWith("v");
      expect(playerOf().getAttribute("src")).toBe("https://signed.test/v2");
      await act(async () => {
        fireEvent.error(playerOf());
      });
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("status").textContent).toBe(
        MESSAGE_WORDS.videoFailed,
      );
    });
  });
});
