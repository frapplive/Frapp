/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { AccessibilityInfo, BackHandler, StyleSheet, Text } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InOverlayLayer } from "@/components/overlay-layer";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";
import { stackScreen } from "@/test/stack-screen";
import { PHOTO_LOAD_FAILED } from "@repo/validation";
import {
  PAGER_GROUND,
  PhotoPager,
  PhotoPagerStatus,
  usePhotoPager,
  type PhotoPage,
  type PhotoPagerState,
} from "./photo-pager";

interface Shot {
  id: string;
}

const shots = (n: number): Shot[] =>
  Array.from({ length: n }, (_, i) => ({ id: `s${i + 1}` }));

let pager!: PhotoPagerState;
/** Hands the host's pager state to the test, from outside its render. */
const keep = (state: PhotoPagerState) => {
  pager = state;
};

function Host({ photos, label }: { photos: Shot[]; label?: string }) {
  const state = usePhotoPager(photos.length);
  keep(state);
  return (
    <PhotoPager
      photos={photos}
      pager={state}
      label={label}
      renderPhoto={(shot) => <Text>{`shot ${shot.id}`}</Text>}
    />
  );
}

function render(node: React.ReactElement): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<FrappThemeProvider>{node}</FrappThemeProvider>);
  });
  return tree;
}

const rerender = (tree: ReactTestRenderer, node: React.ReactElement) =>
  act(() => tree.update(<FrappThemeProvider>{node}</FrappThemeProvider>));

const list = (tree: ReactTestRenderer) =>
  tree.root
    .findByType(InOverlayLayer)
    .find((node) => (node.type as unknown) === "FlatList");

type RenderItem = (info: {
  item: Shot;
  index: number;
}) => React.ReactElement<{ accessibilityLabel: string; style: unknown }>;

describe("PhotoPager (#6330)", () => {
  beforeEach(() => vi.mocked(BackHandler.addEventListener).mockClear());
  afterEach(() => vi.useRealTimers());

  it("draws nothing until opened, then opens in the overlay layer on the photo asked for", () => {
    const tree = render(<Host photos={shots(3)} />);
    expect(tree.root.findAllByType(InOverlayLayer)).toHaveLength(0);
    act(() => pager.open(1));
    expect(tree.root.findAllByType(InOverlayLayer)).toHaveLength(1);
    expect(screenText(tree)).toContain("2 of 3");
    expect(
      tree.root.findAll((node) => (node.type as unknown) === "Modal"),
    ).toHaveLength(0);
    const pages = list(tree);
    expect(pages.props.horizontal).toBe(true);
    expect(pages.props.pagingEnabled).toBe(true);
    expect(pages.props.initialScrollIndex).toBe(1);
  });

  it("counts the page a swipe lands on, and shows no count for one photo", () => {
    const tree = render(<Host photos={shots(3)} />);
    act(() => pager.open(0));
    const width = list(tree).props.getItemLayout(null, 1).length as number;
    act(() =>
      list(tree).props.onMomentumScrollEnd({
        nativeEvent: { contentOffset: { x: width * 2 } },
      }),
    );
    expect(pager.index).toBe(2);
    expect(screenText(tree)).toContain("3 of 3");

    const single = render(<Host photos={shots(1)} />);
    act(() => pager.open(0));
    expect(screenText(single)).not.toContain("1 of 1");
  });

  it("sizes a page to the pager's measured height, never 100% of the list", () => {
    const tree = render(<Host photos={shots(2)} />);
    act(() => pager.open(0));
    expect(StyleSheet.flatten(list(tree).props.style)).toMatchObject({
      flex: 1,
    });
    act(() =>
      list(tree).props.onLayout({ nativeEvent: { layout: { height: 640 } } }),
    );
    const page = (list(tree).props.renderItem as RenderItem)({
      item: { id: "s1" },
      index: 0,
    });
    expect(StyleSheet.flatten(page.props.style)).toMatchObject({
      height: 640,
    });
  });

  it("reads each page as what the photos are", () => {
    const labelled = render(<Host photos={shots(2)} label="Proof" />);
    act(() => pager.open(0));
    expect(
      (list(labelled).props.renderItem as RenderItem)({
        item: { id: "s2" },
        index: 1,
      }).props.accessibilityLabel,
    ).toBe("Proof, photo 2 of 2");

    const bare = render(<Host photos={shots(2)} />);
    act(() => pager.open(0));
    expect(
      (list(bare).props.renderItem as RenderItem)({
        item: { id: "s2" },
        index: 1,
      }).props.accessibilityLabel,
    ).toBe("Photo 2 of 2");
  });

  it("closes from its close", () => {
    const tree = render(<Host photos={shots(2)} />);
    act(() => pager.open(0));
    const close = tree.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === "Close photo",
    );
    act(() => close.props.onPress());
    expect(pager.index).toBeNull();
    expect(tree.root.findAllByType(InOverlayLayer)).toHaveLength(0);
  });

  it("covers the window on an opaque black ground, so nothing reads through a letterbox", () => {
    const tree = render(<Host photos={shots(2)} />);
    act(() => pager.open(0));
    const ground = tree.root
      .findByType(InOverlayLayer)
      .find(
        (node) =>
          (node.type as unknown) === "View" &&
          node.props.accessibilityViewIsModal === true,
      );
    expect(StyleSheet.flatten(ground.props.style)).toMatchObject({
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: PAGER_GROUND,
    });
    expect(PAGER_GROUND).toBe("#000000");
  });

  it("closes on Android's back button, ahead of any sheet, and holds it only while open", () => {
    const tree = render(<Host photos={shots(2)} />);
    const addListener = vi.mocked(BackHandler.addEventListener);
    expect(addListener).not.toHaveBeenCalled();
    act(() => pager.open(0));
    expect(addListener).toHaveBeenCalledWith(
      "hardwareBackPress",
      expect.any(Function),
    );
    const handler = addListener.mock.calls.at(-1)![1] as () => boolean;
    let handled = false;
    act(() => {
      handled = handler();
    });
    expect(handled).toBe(true);
    expect(pager.index).toBeNull();
    expect(tree.root.findAllByType(InOverlayLayer)).toHaveLength(0);
  });

  it("holds the iOS edge swipe only while open", () => {
    const { navigation } = stackScreen([{ name: "(tabs)" }], null);
    const onStack = () =>
      stackScreen(
        [{ name: "(tabs)" }],
        <Host photos={shots(2)} />,
        "stack",
        navigation,
      ).element;
    render(onStack());
    expect(navigation.setOptions).not.toHaveBeenCalled();
    act(() => pager.open(0));
    expect(navigation.setOptions).toHaveBeenLastCalledWith({
      gestureEnabled: false,
    });
    act(() => pager.close());
    expect(navigation.setOptions).toHaveBeenLastCalledWith({
      gestureEnabled: true,
    });
  });

  it("hands a screen reader's focus back to the control that opened it", () => {
    vi.useFakeTimers();
    const send = vi.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    render(<Host photos={shots(2)} />);
    const thumbnail = { id: "thumbnail" };
    act(() => pager.open(1, { currentTarget: thumbnail }));
    act(() => vi.runOnlyPendingTimers());
    send.mockClear();
    act(() => pager.close());
    act(() => vi.runOnlyPendingTimers());
    expect(send).toHaveBeenCalledWith(thumbnail, "focus");
    send.mockRestore();
  });

  it("moves onto the last photo when the one it showed goes, and closes for good when none are left", () => {
    const tree = render(<Host photos={shots(3)} />);
    act(() => pager.open(2));
    rerender(tree, <Host photos={shots(2)} />);
    expect(pager.index).toBe(1);
    expect(screenText(tree)).toContain("2 of 2");
    // Kept there: a photo added after doesn't move the count off the page
    // the list is showing.
    rerender(tree, <Host photos={shots(3)} />);
    expect(pager.index).toBe(1);
    expect(screenText(tree)).toContain("2 of 3");
    rerender(tree, <Host photos={shots(2)} />);

    rerender(tree, <Host photos={[]} />);
    expect(pager.index).toBeNull();
    rerender(tree, <Host photos={shots(1)} />);
    expect(pager.index).toBeNull();
    expect(tree.root.findAllByType(InOverlayLayer)).toHaveLength(0);
  });

  it("ignores a swipe's landing once closed", () => {
    render(<Host photos={shots(2)} />);
    act(() => pager.show(1));
    expect(pager.index).toBeNull();
  });

  it("draws a host's controls beside the close and its note under the photos, about the photo showing", () => {
    function WithSlots() {
      const state = usePhotoPager(3);
      keep(state);
      return (
        <PhotoPager
          photos={shots(3)}
          pager={state}
          renderPhoto={(shot) => <Text>{`shot ${shot.id}`}</Text>}
          actions={(shot) => <Text>{`share ${shot.id}`}</Text>}
          note={(shot) => <Text>{`note ${shot.id}`}</Text>}
        />
      );
    }
    const tree = render(<WithSlots />);
    act(() => pager.open(1));
    const close = tree.root.find(
      (node) => node.props.accessibilityLabel === "Close photo",
    );
    // The close's own `PhotoPagerButton`, then the row it sits in.
    const corner = close
      .parent!.parent!.findAllByType(Text)
      .map((n) => n.props.children);
    expect(corner).toContain("share s2");
    expect(screenText(tree)).toContain("note s2");

    const { onMomentumScrollEnd } = list(tree).props;
    act(() =>
      onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: 402 * 2 } } }),
    );
    expect(screenText(tree)).toContain("share s3");
    expect(screenText(tree)).toContain("note s3");
  });

  it("holds the swipe while a page says its photo is zoomed", () => {
    let page!: PhotoPage;
    const keepPage = (given: PhotoPage) => {
      page = given;
    };
    function Zooming() {
      const state = usePhotoPager(2);
      keep(state);
      return (
        <PhotoPager
          photos={shots(2)}
          pager={state}
          renderPhoto={(shot, given) => {
            keepPage(given);
            return <Text>{`shot ${shot.id}`}</Text>;
          }}
        />
      );
    }
    const tree = render(<Zooming />);
    act(() => pager.open(0));
    const renderItem = list(tree).props.renderItem as RenderItem;
    renderItem({ item: { id: "s1" }, index: 0 });
    expect(list(tree).props.scrollEnabled).toBe(true);

    act(() => page.setZoomed(true));
    expect(list(tree).props.scrollEnabled).toBe(false);
    act(() => page.setZoomed(false));
    expect(list(tree).props.scrollEnabled).toBe(true);
  });

  it("brings the list to the page when its index moves without a swipe", () => {
    // Chat keeps an image's id: a refetch that drops an earlier image moves
    // its index, and the list must follow, or the count and the share would
    // be about the photo beside the one on screen.
    const scrollToIndex = vi.fn();
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(
        <FrappThemeProvider>
          <Host photos={shots(3)} />
        </FrappThemeProvider>,
        {
          createNodeMock: (element) =>
            (element.type as unknown) === "FlatList" ? { scrollToIndex } : {},
        },
      );
    });
    act(() => pager.open(2));
    expect(scrollToIndex).not.toHaveBeenCalled();

    // A swipe moves the list itself: nothing to bring.
    act(() =>
      list(tree).props.onMomentumScrollEnd({
        nativeEvent: { contentOffset: { x: 402 } },
      }),
    );
    expect(pager.index).toBe(1);
    expect(scrollToIndex).not.toHaveBeenCalled();

    act(() => pager.show(0));
    expect(scrollToIndex).toHaveBeenCalledWith({ index: 0, animated: false });
  });

  it("holds the swipe for the zoomed photo only, and lets it go when that photo goes", () => {
    const pages: Record<string, PhotoPage> = {};
    const keepPages = (id: string, given: PhotoPage) => {
      pages[id] = given;
    };
    function Zooming({ photos }: { photos: Shot[] }) {
      const state = usePhotoPager(photos.length);
      keep(state);
      return (
        <PhotoPager
          photos={photos}
          pager={state}
          renderPhoto={(shot, given) => {
            keepPages(shot.id, given);
            return <Text>{`shot ${shot.id}`}</Text>;
          }}
        />
      );
    }
    const tree = render(<Zooming photos={shots(3)} />);
    act(() => pager.open(0));
    const renderItem = list(tree).props.renderItem as RenderItem;
    shots(3).forEach((item, index) => renderItem({ item, index }));

    act(() => pages.s1!.setZoomed(true));
    // Another page fitting (or unmounting) doesn't release it.
    act(() => pages.s2!.setZoomed(false));
    expect(list(tree).props.scrollEnabled).toBe(false);

    rerender(tree, <Zooming photos={shots(3).slice(1)} />);
    expect(list(tree).props.scrollEnabled).toBe(true);
  });

  it("reads a page's hint after its name", () => {
    function Hinted() {
      const state = usePhotoPager(1);
      keep(state);
      return (
        <PhotoPager
          photos={shots(1)}
          pager={state}
          hint="Pinch to zoom"
          renderPhoto={(shot) => <Text>{`shot ${shot.id}`}</Text>}
        />
      );
    }
    const tree = render(<Hinted />);
    act(() => pager.open(0));
    const renderItem = list(tree).props.renderItem as RenderItem;
    const drawn = renderItem({ item: { id: "s1" }, index: 0 });
    expect(
      (drawn.props as { accessibilityHint?: string }).accessibilityHint,
    ).toBe("Pinch to zoom");
  });
});

describe("PhotoPagerStatus", () => {
  it("spins while a photo loads, and says so in the shared words once it can't", () => {
    const loading = render(<PhotoPagerStatus failed={false} />);
    expect(
      loading.root.findAll(
        (node) => (node.type as unknown) === "ActivityIndicator",
      ),
    ).toHaveLength(1);
    expect(screenText(loading)).not.toContain(PHOTO_LOAD_FAILED);

    const failed = render(<PhotoPagerStatus failed />);
    expect(screenText(failed)).toContain(PHOTO_LOAD_FAILED);
    expect(PHOTO_LOAD_FAILED).toBe("Couldn't load this photo.");
  });
});
