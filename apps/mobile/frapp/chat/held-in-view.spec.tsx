import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import {
  HELD_CLEARANCE,
  HELD_SETTLE_MS,
  heldLift,
  heldRoom,
  useHeldInView,
} from "./held-in-view";

/** The stub's window: an iPhone 17's 874 points. The sheet's top, at 37%. */
const SHEET_TOP = 874 * (1 - 0.37);
const LIST = { top: 100, height: 650 };

describe("how far a held message moves (#6990)", () => {
  it("leaves a row already clear of the sheet", () => {
    expect(heldLift(LIST, { top: 300, height: 60 }, SHEET_TOP)).toBe(0);
  });

  it("lifts a row under the sheet until its bottom clears it", () => {
    const row = { top: 640, height: 60 };
    expect(heldLift(LIST, row, SHEET_TOP)).toBe(
      Math.round(700 - (SHEET_TOP - HELD_CLEARANCE)),
    );
  });

  it("brings down a row hidden past the list's top", () => {
    expect(heldLift(LIST, { top: 80, height: 60 }, SHEET_TOP)).toBe(-20);
  });

  it("brings a row too tall for the space in by its bottom edge", () => {
    const row = { top: 0, height: 800 };
    expect(heldLift(LIST, row, SHEET_TOP)).toBe(
      Math.round(800 - (SHEET_TOP - HELD_CLEARANCE)),
    );
  });

  it("makes room the height of what the sheet covers of the list", () => {
    expect(heldRoom(LIST, SHEET_TOP)).toBe(Math.round(750 - SHEET_TOP));
    expect(heldRoom({ top: 100, height: 300 }, SHEET_TOP)).toBe(0);
  });
});

describe("the timeline keeping a held message in view (#6990)", () => {
  let tree: ReactTestRenderer | undefined;
  const scrollToOffset = vi.fn();
  const listRef = { current: { scrollToOffset } };
  let rowTop = 640;
  let seen: ReturnType<typeof useHeldInView> | null = null;

  function Harness({ heldId }: { heldId: string | null }) {
    const held = useHeldInView(heldId, listRef);
    seen = held;
    return createElement(
      "View",
      { ref: held.wrap, testID: "wrap" },
      createElement("View", { ref: held.heldRow, testID: "row" }),
    );
  }
  const draw = async (heldId: string | null) => {
    const ui = createElement(Harness, { heldId });
    await act(async () => {
      if (tree) tree.update(ui);
      else
        tree = create(ui, {
          createNodeMock: (element) => ({
            measureInWindow: (
              done: (x: number, y: number, w: number, h: number) => void,
            ) =>
              (element.props as { testID?: string }).testID === "wrap"
                ? done(0, LIST.top, 402, LIST.height)
                : done(0, rowTop, 402, 60),
          }),
        });
    });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    scrollToOffset.mockReset();
    rowTop = 640;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  it("makes room at the foot, then lifts a row near it once the sheet settles", async () => {
    await draw("m1");
    expect(seen!.room).toBe(heldRoom(LIST, SHEET_TOP));
    // Nothing moves before the sheet has come to rest.
    expect(scrollToOffset).not.toHaveBeenCalled();
    // Read back as the list scrolled: it stands at 500.
    act(() =>
      seen!.onScroll({ nativeEvent: { contentOffset: { y: 500 } } } as never),
    );
    await act(async () => {
      vi.advanceTimersByTime(HELD_SETTLE_MS);
    });
    const lift = heldLift(LIST, { top: 640, height: 60 }, SHEET_TOP);
    expect(scrollToOffset).toHaveBeenCalledWith({
      offset: 500 - lift,
      animated: true,
    });
  });

  it("leaves a row already in view where it is", async () => {
    rowTop = 300;
    await draw("m1");
    await act(async () => {
      vi.advanceTimersByTime(HELD_SETTLE_MS);
    });
    expect(scrollToOffset).not.toHaveBeenCalled();
  });

  it("gives the room back, and moves nothing, once the sheet closes first", async () => {
    await draw("m1");
    await draw(null);
    expect(seen!.room).toBe(0);
    await act(async () => {
      vi.advanceTimersByTime(HELD_SETTLE_MS);
    });
    expect(scrollToOffset).not.toHaveBeenCalled();
  });
});
