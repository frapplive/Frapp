/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { StyleSheet, Text } from "react-native";
import { describe, expect, it } from "vitest";
import { InOverlayLayer } from "@/components/overlay-layer";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";
import { PhotoPager, usePhotoPager, type PhotoPagerState } from "./photo-pager";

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

  it("moves onto the last photo when the one it showed goes, and closes for good when none are left", () => {
    const tree = render(<Host photos={shots(3)} />);
    act(() => pager.open(2));
    rerender(tree, <Host photos={shots(2)} />);
    expect(pager.index).toBe(1);
    expect(screenText(tree)).toContain("2 of 2");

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
});
