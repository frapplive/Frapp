import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AlbumPhoto, CoverFocus } from "@repo/hooks";
import { albumPhoto } from "@/tests/photo-albums";
import { CoverDrag } from "./cover-drag";

/**
 * A cover dragged to the part of it to hold in view. It is drawn 800 by 400
 * here, so a photo 1600 by 1000 has 100 to slide up and down in.
 */
const TALL = albumPhoto("tall", { height: 1000 });
/** 1600 wide in the cover: 800 to slide across in. */
const WIDE = albumPhoto("wide", { width: 2400, height: 600 });

function Harness({ photo, from }: { photo: AlbumPhoto; from: CoverFocus }) {
  const [focus, setFocus] = useState(from);
  return <CoverDrag photo={photo} focus={focus} onMoved={setFocus} />;
}

const draw = (photo: AlbumPhoto, from: CoverFocus = { x: 50, y: 50 }) =>
  render(<Harness photo={photo} from={from} />);
const slider = () => screen.getByRole("slider", { name: "Drag to move" });
const at = () => Number(slider().getAttribute("aria-valuenow"));
const heldAt = () => screen.getByAltText("").style.objectPosition;
const pointer = (
  kind: "Down" | "Move" | "Up" | "Cancel",
  clientX: number,
  clientY: number,
  button = 0,
) => fireEvent[`pointer${kind}`](slider(), { button, clientX, clientY });

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  // A press made here is no real pointer, which jsdom won't capture.
  vi.spyOn(Element.prototype, "setPointerCapture").mockReturnValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("a cover dragged into place", () => {
  it("slides under the pointer, and says where it rests once let go", () => {
    draw(TALL);
    pointer("Down", 300, 200);
    pointer("Move", 380, 230);
    // Down 30 of its 100, and still across, which it has no room to move in.
    expect(heldAt()).toBe("50% 20%");
    pointer("Up", 380, 230);
    expect(at()).toBe(20);
    expect(heldAt()).toBe("50% 20%");
    // Let go, it stays.
    pointer("Move", 380, 300);
    expect(heldAt()).toBe("50% 20%");
  });

  it("goes on from where it was left, and stops at its edges", () => {
    draw(TALL);
    pointer("Down", 0, 0);
    pointer("Up", 0, 30);
    pointer("Down", 0, 0);
    pointer("Up", 0, 10);
    expect(at()).toBe(10);
    pointer("Down", 0, 0);
    pointer("Up", 0, 500);
    expect(at()).toBe(0);
    pointer("Down", 0, 0);
    pointer("Up", 0, -500);
    expect(at()).toBe(100);
  });

  it("isn't dragged by a right click", () => {
    draw(TALL);
    pointer("Down", 0, 0, 2);
    pointer("Up", 0, 30, 2);
    expect(at()).toBe(50);
  });

  it("moves with the arrow keys the way it runs past the cover, no further than its edge", async () => {
    draw(TALL, { x: 50, y: 92 });
    expect(slider()).toHaveFocus();
    expect(slider()).toHaveAttribute("aria-orientation", "vertical");
    await userEvent.keyboard("{ArrowDown}");
    expect(at()).toBe(87);
    await userEvent.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}");
    expect(at()).toBe(100);
    await userEvent.keyboard("{ArrowLeft}{ArrowRight}");
    expect(heldAt()).toBe("50% 100%");
  });

  it("goes across for a photo wider than the cover", async () => {
    draw(WIDE);
    expect(slider()).toHaveAttribute("aria-orientation", "horizontal");
    await userEvent.keyboard("{ArrowRight}");
    expect(heldAt()).toBe("45% 50%");
    await userEvent.keyboard("{ArrowUp}");
    expect(heldAt()).toBe("45% 50%");
    pointer("Down", 0, 0);
    pointer("Up", -80, 40);
    expect(heldAt()).toBe("55% 50%");
  });

  it("has nothing to drag in a photo the cover's own shape", () => {
    draw(albumPhoto("same", { height: 800 }));
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.queryByText("Drag to move")).toBeNull();
    expect(screen.getByAltText("")).toHaveAttribute(
      "src",
      "https://storage.test/same.jpg",
    );
  });

  it("learns an older photo's size once it has loaded", () => {
    draw(albumPhoto("old", { width: null, height: null }));
    expect(screen.queryByRole("slider")).toBeNull();
    const image = screen.getByAltText("");
    Object.defineProperties(image, {
      naturalWidth: { value: 1600 },
      naturalHeight: { value: 1000 },
    });
    fireEvent.load(image);
    expect(slider()).toHaveFocus();
    pointer("Down", 0, 0);
    pointer("Up", 0, 30);
    expect(at()).toBe(20);
  });
});
