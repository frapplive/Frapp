import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FIRST_SCREEN_SCENE, firstScreenArrival } from "@repo/validation";

const motionAsked = vi.hoisted(() => ({ reduce: false }));
vi.mock("@/lib/use-reduce-motion", () => ({
  useReduceMotion: () => motionAsked.reduce,
}));
// The kit's provider reads the chapter's colour; there is no chapter here.
vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
}));

import { screenText } from "@/test/screen-text";
import { FrappUi } from "../../ui/provider";
import { ChapterInUse } from "./chapter-in-use";

/** The first screen's picture of a chapter using Frapp (#8311). */
describe("the phone's chapter in use", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    motionAsked.reduce = false;
  });

  const draw = () => {
    act(() => {
      tree = create(
        <FrappUi>
          <ChapterInUse />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const scene = () =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "View" &&
        node.props.testID === "chapter-in-use",
    );
  const parts = (testID: string) =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "View" && node.props.testID === testID,
    );
  /** What each part was handed to arrive with. */
  const arrivals = () =>
    tree!.root
      .findAll((node) => (node.type as unknown) === "Animated.View")
      .map((node) => node.props.entering)
      .filter((entering) => entering?.animation === "FadeInDown");
  /** Lays the scene out: its own height, then each part's place in it. */
  const layOut = (room: number, ends: readonly number[]) =>
    act(() => {
      scene().props.onLayout({ nativeEvent: { layout: { height: room } } });
      parts("scene-part").forEach((part, index) =>
        part.props.onLayout({
          nativeEvent: {
            layout: { y: ends[index]! - 10, height: 10 },
          },
        }),
      );
    });

  it("is one picture with one line for a screen reader, and takes no touch", () => {
    draw();
    expect(scene().props.accessibilityRole).toBe("image");
    expect(scene().props.accessibilityLabel).toBe(FIRST_SCREEN_SCENE.label);
    expect(scene().props.pointerEvents).toBe("none");
    const words = screenText(tree!);
    for (const post of FIRST_SCREEN_SCENE.posts) {
      expect(words).toContain(post.words);
      if (post.card) expect(words).toContain(post.card.title);
    }
    expect(words).toContain(FIRST_SCREEN_SCENE.chapter);
  });

  it("brings its parts in one after another", () => {
    draw();
    expect(arrivals().map((entering) => entering.delayMs)).toEqual(
      [...FIRST_SCREEN_SCENE.posts, null].map((_, index) =>
        firstScreenArrival(index),
      ),
    );
  });

  it("is whole from the start with Reduce Motion on", () => {
    motionAsked.reduce = true;
    draw();
    expect(arrivals()).toEqual([]);
    expect(parts("scene-part")).toHaveLength(
      FIRST_SCREEN_SCENE.posts.length + 1,
    );
  });

  it("leaves out the parts a short phone has no room for, whole, and cuts none", () => {
    draw();
    // Room for the first two posts; the third and the typing row end past it.
    layOut(400, [180, 380, 460, 500]);
    expect(parts("scene-part")).toHaveLength(2);
    expect(parts("scene-part-left-out")).toHaveLength(2);
    // A taller phone has room for all of it.
    act(() =>
      scene().props.onLayout({ nativeEvent: { layout: { height: 520 } } }),
    );
    expect(parts("scene-part-left-out")).toHaveLength(0);
  });
});
