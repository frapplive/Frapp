import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { timing } from "@repo/theme/tokens";
import { CONTROL_WORDS, MESSAGE_WORDS } from "@repo/validation";
import { MediaViewer, swipeStep, type MediaAction } from "./media-viewer";
import { S } from "./symbol";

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
      screen.getByRole("button", { name: MESSAGE_WORDS.zoomOut }),
    ).toBeTruthy();
    // Zoomed, the sides pan rather than step.
    expect(
      screen.queryByRole("button", { name: MESSAGE_WORDS.nextPhoto }),
    ).toBeNull();

    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(photo.style.transform).toContain("scale(1)");
    expect(
      screen.queryByRole("button", { name: MESSAGE_WORDS.zoomOut }),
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
      screen.getByRole("button", { name: MESSAGE_WORDS.zoomIn }),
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

  it("runs a \"...\" row once it has closed, leaving the focus to a row that takes it", async () => {
    const reply = vi.fn();
    const user = userEvent.setup();
    render(
      <Harness
        more={[{ label: "Reply", icon: <S.reply />, run: reply, takesFocus: true }]}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: MESSAGE_WORDS.photoMore }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Reply" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(() => new Promise((done) => requestAnimationFrame(done)));
    expect(reply).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(
      screen.getByRole("button", { name: "Tile A" }),
    );
  });

  it("draws no \"...\" with nothing in it", () => {
    render(<Harness />);
    expect(
      screen.queryByRole("button", { name: MESSAGE_WORDS.photoMore }),
    ).toBeNull();
    expect(screen.getByRole("button", { name: CONTROL_WORDS.close })).toBeTruthy();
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
});
