import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Text } from "react-native";

const router = vi.hoisted(() => ({ back: vi.fn() }));
vi.mock("expo-router", () => ({
  useRouter: () => router,
  usePathname: () => "/",
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { radius } from "@repo/theme/phone";
import { Button } from "@/frapp/ui/button";
import { FloatingHeader, TitleMark } from "@/frapp/ui/floating-header";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { drawnSymbols } from "@/test/symbols";

/**
 * The glass header over a conversation, an open file or a photo (#7834): the
 * one header that keeps its own way back.
 */
const flat = (style: unknown): Record<string, unknown> =>
  Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

let tree: ReactTestRenderer | undefined;
const draw = async (ui: React.ReactElement) => {
  await act(async () => {
    if (tree) tree.update(<FrappUi>{ui}</FrappUi>);
    else tree = create(<FrappUi>{ui}</FrappUi>);
  });
};
const pressable = (label: string) =>
  tree!.root.find(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  );

beforeEach(() => router.back.mockClear());
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("the floating header", () => {
  const order = () =>
    tree!.root
      .findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityRole === "button",
      )
      .map((node) => node.props.accessibilityLabel);

  it("is three pieces of glass: a round way back, the title's pill, a round More (#7834)", async () => {
    const onTitle = vi.fn();
    await draw(
      <FloatingHeader
        title="general"
        backTo="Chat"
        onLead={vi.fn()}
        onTitle={onTitle}
        titleLabel="Details of # general"
        titleCue="open"
        titleIcon={<TitleMark symbol="channel" />}
        more={[{ label: "Search", icon: "search", onSelect: vi.fn() }]}
      />,
    );
    const glasses = tree!.root.findAll(
      (node) => typeof node.type === "string" && node.props.testID === "glass",
    );
    expect(glasses).toHaveLength(3);
    // The way back and More are circles, so a press lights a circle.
    for (const button of [glasses[0]!, glasses[2]!]) {
      const style = flat(button.props.style);
      expect(style.borderRadius).toBe(radius.full);
      expect(style.width).toBe(style.height);
    }
    expect(order()).toEqual([
      "Back to Chat",
      "Details of # general",
      "More for general",
    ]);
    act(() => pressable("Details of # general").props.onPress());
    expect(onTitle).toHaveBeenCalledTimes(1);
  });

  it("draws a screen's two things in one piece of glass, in More's place (#8548)", async () => {
    const [threads, start] = [vi.fn(), vi.fn()];
    await draw(
      <FloatingHeader
        title="Frapp Intelligence"
        titleMark={<Text>Its own mark</Text>}
        backTo="Chat"
        onLead={vi.fn()}
        pair={[
          {
            symbol: "history",
            label: "All threads",
            track: "All threads",
            onPress: threads,
          },
          {
            symbol: "compose",
            label: "New thread",
            track: "New thread",
            onPress: start,
          },
        ]}
      />,
    );
    expect(order()).toEqual(["Back to Chat", "All threads", "New thread"]);
    act(() => pressable("All threads").props.onPress());
    act(() => pressable("New thread").props.onPress());
    expect(threads).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
    // The mark is drawn; the title is still what is read out.
    expect(screenText(tree!)).toContain("Its own mark");
    expect(
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityLabel === "Frapp Intelligence",
      ),
    ).toHaveLength(1);
  });

  it("keeps room for the way back and More beside a long title", async () => {
    await draw(
      <FloatingHeader
        title="who is bringing the canopy tent on saturday morning"
        backTo="# general"
        onLead={vi.fn()}
        more={[{ label: "Search", icon: "search", onSelect: vi.fn() }]}
      />,
    );
    const [back, , more] = tree!.root.findAll(
      (node) => typeof node.type === "string" && node.props.testID === "glass",
    );
    for (const button of [back!, more!]) {
      const { width } = flat(button.props.style);
      let side = button.parent!;
      while (typeof side.type !== "string") side = side.parent!;
      expect(flat(side.props.style).minWidth).toBe(width);
    }
  });

  it("opens a panel under the title in place of a screen (#7974)", async () => {
    await draw(
      <FloatingHeader
        title="Room layout"
        titleLabel="Details"
        titlePanel={(close) => (
          <Button label="Chapter meeting" onPress={close} />
        )}
      />,
    );
    expect(screenText(tree!)).not.toContain("Chapter meeting");
    act(() => pressable("Details").props.onPress());
    expect(pressable("Details").props.accessibilityState).toEqual({
      expanded: true,
    });
    act(() => pressable("Chapter meeting").props.onPress({}));
    expect(screenText(tree!)).not.toContain("Chapter meeting");
  });

  it("names its close for the page, and does what the page asks", async () => {
    const onLead = vi.fn();
    await draw(
      <FloatingHeader title="Room layout" lead="close" onLead={onLead} />,
    );
    act(() => pressable("Close Room layout").props.onPress());
    expect(onLead).toHaveBeenCalledTimes(1);
  });

  it("goes back by itself, and names More for the thing its title doesn't", async () => {
    await draw(
      <FloatingHeader
        thing="this photo"
        more={[{ label: "Save", icon: "download", onSelect: vi.fn() }]}
      />,
    );
    expect(order()).toEqual(["Back", "More for this photo"]);
    act(() => pressable("Back").props.onPress());
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it("marks a door with a down chevron, or a right one where it pushes a screen", async () => {
    const door = { title: "general", onTitle: vi.fn(), titleLabel: "Members" };
    const symbols = () => drawnSymbols(tree!.root).map((each) => each.name);
    await draw(<FloatingHeader {...door} />);
    expect(symbols()).toEqual(["back", "expand"]);
    await draw(<FloatingHeader {...door} titleCue="open" />);
    expect(symbols()).toEqual(["back", "open"]);
    // The chevron is inside the door a screen reader reaches by its name.
    expect(order()).toEqual(["Back", "Members"]);
  });
});
