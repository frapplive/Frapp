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
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { timing } from "@repo/theme/tokens";
import { CONTROL_WORDS, MESSAGE_WORDS } from "@repo/validation";
import { MediaViewer, swipeStep, type MediaAction } from "./media-viewer";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * Photos opened large on web (#8280): a click off the photo closes, a click
 * on it zooms, Escape fits a zoomed photo before it closes, the "..." holds
 * the photo's other actions, and the controls rest once the mouse does.
 */
const ITEMS = [
  { id: "a", src: "https://signed.test/a", alt: "Photo A" },
  { id: "b", src: "https://signed.test/b", alt: "Photo B" },
];

function Harness({
  more,
  onClose = vi.fn(),
}: {
  more?: MediaAction[];
  onClose?: () => void;
}) {
  const [index, setIndex] = useState<number | null>(0);
  return (
    <>
      <button type="button" data-tile="a" onClick={() => setIndex(0)}>
        Tile A
      </button>
      <MediaViewer
        items={ITEMS}
        index={index}
        onIndex={setIndex}
        onClose={() => {
          setIndex(null);
          onClose();
        }}
        label="Spring formal"
        lead={<span>Spring formal</span>}
        more={more}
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

describe("MediaViewer", () => {
  it("closes on a click in the dark around the photo, not on the photo", async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Harness onClose={onClose} />);
    const dialog = screen.getByRole("dialog", { name: "Spring formal" });

    await user.click(within(dialog).getByRole("img", { name: "Photo A" }));
    expect(onClose).not.toHaveBeenCalled();

    await user.click(within(dialog).getByTestId("media-viewer-stage"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("doesn't close at the end of a swipe in the dark, and steps", () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const stage = screen.getByTestId("media-viewer-stage");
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
        more={[{ label: "Reply", icon: <Symbol name="reply" />, run: reply }]}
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
    const stage = screen.getByTestId("media-viewer-stage");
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
    const stage = screen.getByTestId("media-viewer-stage");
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

  describe("a video", () => {
    const VIDEOS = [
      { id: "a", src: "https://signed.test/a", alt: "Photo A" },
      {
        id: "v",
        src: "https://signed.test/v1",
        alt: "Clip.mov",
        thumb: "https://signed.test/v-poster",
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
      const [index, setIndex] = useState<number | null>(start);
      return (
        <MediaViewer
          items={VIDEOS}
          index={index}
          onIndex={setIndex}
          onClose={() => setIndex(null)}
          label="Clip"
          lead={<span>Clip</span>}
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
