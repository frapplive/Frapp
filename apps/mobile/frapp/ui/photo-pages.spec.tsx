import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Haptics from "expo-haptics";
import { Keyboard } from "react-native";
import { gesture } from "@repo/theme/tokens";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { MESSAGE_WORDS, closeLabel, moreLabel } from "@repo/validation";
import { Round } from "@/frapp/ui/bar-middle";
import { useOnePress } from "@/frapp/ui/one-press";
import { PhotoPages, type PhotoAction } from "@/frapp/ui/photo-pages";
import { FrappUi } from "@/frapp/ui/provider";
import { flatStyle } from "@/test/flat-style";
import { screenText } from "@/test/screen-text";

/**
 * The phone's photo viewer (#8280): a drag up or down closes it past
 * `gesture.dismiss` with a tick at the point, a tap hides the glass, a long
 * press opens its actions as a menu, and zoomed, the pager holds still.
 */
type Handlers = Record<string, (...args: unknown[]) => void>;
type Built = {
  kind: string;
  handlers?: Handlers;
  config?: Record<string, unknown>;
  gestures?: Built[];
};

/** Every gesture of a kind in a composed gesture, depth first. */
function gesturesOf(root: Built, kind: string): Built[] {
  if (root.kind === kind) return [root];
  return (root.gestures ?? []).flatMap((one) => gesturesOf(one, kind));
}

const PAGES = [
  {
    id: "a",
    label: "IMG_1.jpg",
    original: { uri: "https://files.test/a", cacheKey: "a" },
    preview: null,
  },
  {
    id: "b",
    label: "IMG_2.jpg",
    original: { uri: "https://files.test/b", cacheKey: "b" },
    preview: null,
  },
];

describe("PhotoPages", () => {
  let tree: ReactTestRenderer | undefined;
  const onClose = vi.fn();
  const reply = vi.fn();
  beforeEach(() => {
    onClose.mockClear();
    reply.mockClear();
    vi.mocked(Haptics.selectionAsync).mockClear();
    vi.mocked(Haptics.impactAsync).mockClear();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const actions: PhotoAction[] = [
    { label: "Reply", symbol: "reply", onPress: reply },
  ];
  const draw = (offered: readonly PhotoAction[] = actions) => {
    act(() => {
      tree = create(
        <FrappUi>
          <PhotoPages
            pages={PAGES}
            openId="a"
            onShow={vi.fn()}
            onClose={onClose}
            title="Tess Vaughn"
            meta="Today at 6:40 PM"
            actions={offered}
          />
        </FrappUi>,
      );
    });
    return tree!;
  };
  /** The shown page's composed gesture. */
  const shownGesture = (drawn: ReactTestRenderer) =>
    drawn.root.findAll(
      (node) => (node.type as unknown) === "GestureDetector",
    )[0]!.props.gesture as Built;

  it("puts the keyboard away, which would cover the bar at the foot", () => {
    const dismiss = vi.spyOn(Keyboard, "dismiss");
    dismiss.mockClear();
    draw();
    expect(dismiss).toHaveBeenCalledOnce();
  });

  it("says whose it is, which of how many, and when, naming its buttons for the photo", () => {
    const drawn = draw();
    const text = screenText(drawn);
    expect(text).toContain("Tess Vaughn");
    expect(text).toContain(
      `${MESSAGE_WORDS.photoPlace(1, 2)} · Today at 6:40 PM`,
    );
    expect(
      drawn.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityLabel === closeLabel(MESSAGE_WORDS.thisPhoto),
      ),
    ).not.toHaveLength(0);
    expect(
      drawn.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityLabel === moreLabel(MESSAGE_WORDS.thisPhoto),
      ),
    ).toHaveLength(0);
  });

  it("holds two actions and the main one in the bar, and all of them in its name's menu", () => {
    const say = (label: string, main?: boolean): PhotoAction => ({
      label,
      symbol: "copy",
      onPress: vi.fn(),
      main,
    });
    const drawn = draw([
      say("Reply"),
      say("Share"),
      say("Save to Photos", true),
      say("Copy Image"),
    ]);
    const bar = drawn.root.findByProps({ testID: "photo-viewer-actions" });
    const buttons = (within: typeof bar) =>
      within
        .findAll((node) => (node.type as unknown) === "Pressable")
        .map((node) => node.props.accessibilityLabel);
    expect(buttons(bar)).toEqual([
      closeLabel(MESSAGE_WORDS.thisPhoto),
      "Reply",
      "Share",
      "Save to Photos",
    ]);
    const [name] = drawn.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === moreLabel(MESSAGE_WORDS.thisPhoto),
    );
    act(() => name!.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }));
    expect(
      drawn.root
        .findAll(
          (node) =>
            (node.type as unknown) === "Pressable" &&
            node.props.accessibilityRole === "menuitem",
        )
        .map((node) => node.props.accessibilityLabel),
    ).toEqual(["Reply", "Share", "Save to Photos", "Copy Image"]);
  });

  // Its close is where the page under it has Back.
  it("doesn't leave the page under it on the second tap of its close", () => {
    const leave = vi.fn();
    const Under = () => {
      const once = useOnePress();
      return <Round symbol="back" label="Back" onPress={once(leave)} />;
    };
    const at = (openId: string | null) => (
      <FrappUi>
        <Under />
        <PhotoPages
          pages={PAGES}
          openId={openId}
          onShow={vi.fn()}
          onClose={onClose}
          title="Tess Vaughn"
        />
      </FrappUi>
    );
    act(() => {
      tree = create(at("a"));
    });
    const press = (label: string) =>
      act(() =>
        tree!.root
          .findAll(
            (node) =>
              (node.type as unknown) === "Pressable" &&
              node.props.accessibilityLabel === label,
          )[0]!
          .props.onPress(),
      );
    press(closeLabel(MESSAGE_WORDS.thisPhoto));
    act(() => tree!.update(at(null)));
    press("Back");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(leave).not.toHaveBeenCalled();
  });

  it("closes on a drag past the point, with a tick there, and springs back short of it", () => {
    const drawn = draw();
    const [pan] = gesturesOf(shownGesture(drawn), "pan");
    // Fitted, a sideways move is the pager's.
    expect(pan!.config?.failOffsetX).toEqual([-gesture.drag, gesture.drag]);

    act(() => pan!.handlers!.onChange!({ changeX: 0, changeY: 40 }));
    act(() => pan!.handlers!.onEnd!({ velocityY: 0 }));
    expect(onClose).not.toHaveBeenCalled();
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();

    act(() =>
      pan!.handlers!.onChange!({ changeX: 0, changeY: gesture.dismiss + 20 }),
    );
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    act(() => pan!.handlers!.onEnd!({ velocityY: 0 }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes on a flick from short of the point", () => {
    const drawn = draw();
    const [pan] = gesturesOf(shownGesture(drawn), "pan");
    act(() => pan!.handlers!.onChange!({ changeX: 0, changeY: -30 }));
    act(() => pan!.handlers!.onEnd!({ velocityY: -(gesture.fling + 1) }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("springs back on a flick back towards the middle", () => {
    const drawn = draw();
    const [pan] = gesturesOf(shownGesture(drawn), "pan");
    act(() => pan!.handlers!.onChange!({ changeX: 0, changeY: 80 }));
    act(() => pan!.handlers!.onEnd!({ velocityY: -(gesture.fling + 1) }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps the glass up on a photo that couldn't load, which still drags away", () => {
    const drawn = draw();
    const top = () => drawn.root.findByProps({ testID: "photo-viewer-top" });
    const single = () =>
      gesturesOf(shownGesture(drawn), "tap").find(
        (one) => !one.config?.numberOfTaps,
      )!;
    act(() => single().handlers!.onEnd!({}, true));
    expect(top().props.pointerEvents).toBe("none");
    const image = drawn.root.findAll(
      (node) => typeof node.props.onFailed === "function",
    )[0]!;
    act(() => image.props.onFailed());
    expect(top().props.pointerEvents).toBe("box-none");
    act(() => single().handlers!.onEnd!({}, true));
    expect(top().props.pointerEvents).toBe("box-none");
    const [pan] = gesturesOf(shownGesture(drawn), "pan");
    act(() =>
      pan!.handlers!.onChange!({ changeX: 0, changeY: gesture.dismiss + 20 }),
    );
    act(() => pan!.handlers!.onEnd!({ velocityY: 0 }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("hides the glass on a tap and brings it back on another", () => {
    const drawn = draw();
    const top = () => drawn.root.findByProps({ testID: "photo-viewer-top" });
    expect(top().props.pointerEvents).toBe("box-none");
    const taps = gesturesOf(shownGesture(drawn), "tap");
    // The double-tap zooms; the single tap is the other.
    const single = taps.find((one) => !one.config?.numberOfTaps)!;
    act(() => single.handlers!.onEnd!({}, true));
    expect(top().props.pointerEvents).toBe("none");
    expect(
      drawn.root.findByProps({ testID: "photo-viewer-actions" }).props
        .pointerEvents,
    ).toBe("none");
    act(() => single.handlers!.onEnd!({}, true));
    expect(top().props.pointerEvents).toBe("box-none");
  });

  it("opens its actions as a menu on a long press, with a tap you feel", () => {
    const drawn = draw();
    const [hold] = gesturesOf(shownGesture(drawn), "longPress");
    act(() => hold!.handlers!.onStart!({ absoluteX: 100, absoluteY: 300 }));
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    const row = drawn.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "menuitem" &&
        node.props.accessibilityLabel === "Reply",
    )[0];
    expect(row).toBeDefined();
  });

  it("holds the pager still while the photo is zoomed", () => {
    const drawn = draw();
    const pager = () =>
      drawn.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "image" &&
          node.props.horizontal,
      )[0]!;
    expect(pager().props.scrollEnabled).toBe(true);
    const [pinch] = gesturesOf(shownGesture(drawn), "pinch");
    act(() =>
      pinch!.handlers!.onChange!({ scaleChange: 2, focalX: 0, focalY: 0 }),
    );
    expect(pager().props.scrollEnabled).toBe(false);
    // Zoomed, a drag looks around rather than closing.
    const [pan] = gesturesOf(shownGesture(drawn), "pan");
    expect(pan!.config?.failOffsetX).toBeUndefined();
    act(() => pan!.handlers!.onChange!({ changeX: 0, changeY: 300 }));
    act(() => pan!.handlers!.onEnd!({ velocityY: 0 }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("pages again on a zoomed photo it left by a screen reader's step and came back to", () => {
    const viewer = (openId: string) => (
      <FrappUi>
        <PhotoPages
          pages={PAGES}
          openId={openId}
          onShow={vi.fn()}
          onClose={onClose}
          title="Tess Vaughn"
          actions={actions}
        />
      </FrappUi>
    );
    act(() => {
      tree = create(viewer("a"));
    });
    const drawn = tree!;
    const pager = () =>
      drawn.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityRole === "image" &&
          node.props.horizontal,
      )[0]!;
    const [pinch] = gesturesOf(shownGesture(drawn), "pinch");
    act(() =>
      pinch!.handlers!.onChange!({ scaleChange: 2, focalX: 0, focalY: 0 }),
    );
    expect(pager().props.scrollEnabled).toBe(false);
    act(() => drawn.update(viewer("b")));
    act(() => drawn.update(viewer("a")));
    expect(pager().props.scrollEnabled).toBe(true);
  });

  describe("an album's photos, which can be thousands", () => {
    const WIDTH = 402;
    const onShow = vi.fn();
    const MANY = Array.from({ length: 30 }, (_, at) => ({
      id: `p-${at + 1}`,
      label: "Spring formal",
      original: { uri: `https://files.test/${at + 1}`, cacheKey: `${at + 1}` },
      preview: null,
    }));
    const viewer = (openId: string, total?: number) => (
      <FrappUi>
        <PhotoPages
          pages={MANY}
          total={total}
          openId={openId}
          onShow={onShow}
          onClose={onClose}
          title="Spring formal"
        />
      </FrappUi>
    );
    const open = (openId: string, total?: number) => {
      act(() => {
        tree = create(viewer(openId, total));
      });
    };
    const pager = () =>
      tree!.root.find((node) => (node.type as unknown) === "ScrollView");
    /** The photos drawn, and the room held for the rest each side of them. */
    const drawn = () => {
      const pages = pager().children as ReactTestInstance[];
      const width = (page: ReactTestInstance) =>
        flatStyle(page.props.style).width as number;
      return {
        photos: pager()
          .findAllByType("ExpoImage" as never)
          .map((image) => image.props.recyclingKey as string),
        before: width(pages[0]!) / WIDTH,
        after: width(pages.at(-1)!) / WIDTH,
      };
    };
    beforeEach(() => onShow.mockClear());

    it("draws only the photos around the one shown, the rest holding their place", () => {
      open("p-10");
      expect(drawn()).toEqual({
        photos: ["p-8", "p-9", "p-10", "p-11", "p-12"],
        before: 7,
        after: 18,
      });
      act(() => tree!.update(viewer("p-1")));
      expect(drawn()).toEqual({
        photos: ["p-1", "p-2", "p-3"],
        before: 0,
        after: 27,
      });
      act(() => tree!.update(viewer("p-30")));
      expect(drawn()).toEqual({
        photos: ["p-28", "p-29", "p-30"],
        before: 27,
        after: 0,
      });
    });

    it("keeps up with a few quick swipes before they settle", () => {
      open("p-10");
      act(() =>
        pager().props.onScroll({
          nativeEvent: { contentOffset: { x: 13 * WIDTH + 20 } },
        }),
      );
      expect(drawn().photos).toEqual(MANY.slice(7, 16).map((one) => one.id));
      act(() =>
        pager().props.onMomentumScrollEnd({
          nativeEvent: { contentOffset: { x: 13 * WIDTH } },
        }),
      );
      expect(onShow).toHaveBeenCalledExactlyOnceWith("p-14");
      act(() => tree!.update(viewer("p-14")));
      expect(drawn().photos).toEqual(MANY.slice(11, 16).map((one) => one.id));
    });

    it("counts the photos not read yet, and steps no further than those read", () => {
      open("p-30", 2432);
      expect(screenText(tree!)).toContain("30 of 2,432");
      expect(pager().props.accessibilityLabel).toBe(
        "Spring formal, Photo 30 of 2,432",
      );
      const step = (actionName: "previous" | "next") =>
        act(() =>
          pager().props.onAccessibilityAction({ nativeEvent: { actionName } }),
        );
      step("next");
      expect(onShow).not.toHaveBeenCalled();
      step("previous");
      expect(onShow).toHaveBeenCalledExactlyOnceWith("p-29");
    });
  });
});
