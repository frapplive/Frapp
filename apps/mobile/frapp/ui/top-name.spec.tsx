import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Text } from "react-native";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { color } from "@repo/theme/phone";
import { flatStyle } from "@/test/flat-style";
import { pressNames } from "@/test/press-names";
import { screenText } from "@/test/screen-text";
import { FrappUi } from "./provider";
import { TopName, TopPlace } from "@repo/ui/phone/top-name";

let tree: ReactTestRenderer | undefined;
const draw = (ui: React.ReactElement) =>
  act(() => {
    tree = create(<FrappUi>{ui}</FrappUi>);
  });
const at = { nativeEvent: { pageX: 0, pageY: 0 } };
const byLabel = (label: string) =>
  tree!.root.findAll(
    (node) =>
      typeof node.type === "string" && node.props.accessibilityLabel === label,
  );
const glass = () =>
  tree!.root.findAll(
    (node) => typeof node.type === "string" && node.props.testID === "glass",
  );
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

const entries = [
  { label: "Search", icon: "search" as const, onSelect: vi.fn() },
  { label: "Members", icon: "people" as const, onSelect: vi.fn() },
];
beforeEach(() => entries.forEach((entry) => entry.onSelect.mockClear()));

describe("the name at the top of a conversation (#9141)", () => {
  it("is a heading on no glass, whose press opens the page's menu", () => {
    draw(<TopName name="general" entries={entries} />);
    expect(glass()).toHaveLength(0);
    expect(byLabel("general")[0]!.props.accessibilityRole).toBe("header");
    const door = byLabel("More for general")[0]!;
    expect(door.props.accessibilityRole).toBe("button");
    act(() => door.props.onPress(at));
    act(() => byLabel("Search")[0]!.props.onPress());
    expect(entries[0]!.onSelect).toHaveBeenCalledTimes(1);
    // Never the channel's own name.
    expect(pressNames(tree!.root).join()).not.toContain("general");
  });

  it("opens the menu from anywhere on the name, not only its chevron", () => {
    draw(<TopName name="general" entries={entries} />);
    const [name] = tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessible === false,
    );
    act(() => name!.props.onPress(at));
    expect(byLabel("Search")).toHaveLength(1);
  });

  it("gives a menu of one row that row's own button, on glass", () => {
    draw(<TopName name="Frapp Intelligence" entries={entries.slice(0, 1)} />);
    expect(byLabel("More for Frapp Intelligence")).toHaveLength(0);
    expect(glass()).toHaveLength(1);
    act(() => byLabel("Search")[0]!.props.onPress());
    expect(entries[0]!.onSelect).toHaveBeenCalledTimes(1);
  });

  // It stands on no glass over whatever scrolls under it (WCAG 1.4.3).
  it("is never faint, nor is its line", () => {
    draw(
      <TopName
        name="general"
        entries={entries}
        line={{ words: "Chapter meeting tonight" }}
      />,
    );
    const inks = tree!.root
      .findAllByType(Text)
      .map((node) => flatStyle(node.props.style).color);
    expect(inks.length).toBeGreaterThan(1);
    expect(inks).not.toContain(color.textFaint);
  });

  it("is only a name where there is no menu", () => {
    draw(<TopName name="Founders Day" entries={[]} />);
    expect(byLabel("More for Founders Day")).toHaveLength(0);
    expect(screenText(tree!)).toContain("Founders Day");
  });

  it("draws a name that is its own mark, and still reads the name", () => {
    draw(
      <TopName
        name="Frapp Intelligence"
        mark={<Text>Its own mark</Text>}
        entries={[]}
      />,
    );
    expect(screenText(tree!)).toContain("Its own mark");
    expect(byLabel("Frapp Intelligence")).toHaveLength(1);
  });

  it("opens what its line names, apart from the menu", () => {
    const open = vi.fn();
    draw(
      <TopName
        name="general"
        entries={entries}
        line={{
          words: "Chapter meeting tonight",
          label: "Open Chapter meeting",
          track: "Channel: its meeting",
          onPress: open,
        }}
      />,
    );
    const line = byLabel("Open Chapter meeting")[0]!;
    // A touch low on the name is the name's, not its line's.
    expect(line.props.hitSlop.top).toBe(0);
    act(() => line.props.onPress());
    expect(open).toHaveBeenCalledTimes(1);
    expect(byLabel("Search")).toHaveLength(0);
  });
});

describe("the top of a page that is part of another", () => {
  it("says what it is part of, reads what it is, and holds its menu", () => {
    draw(
      <TopPlace
        title="Who has the keys?"
        place="Thread in #general"
        entries={entries}
      />,
    );
    expect(screenText(tree!)).toContain("Thread in #general");
    expect(
      byLabel("Who has the keys?. Thread in #general")[0]!.props
        .accessibilityRole,
    ).toBe("header");
    expect(byLabel("More for Who has the keys?")).toHaveLength(1);
    // Round, on glass, as every page's is: messages pass under it.
    expect(glass()).toHaveLength(1);
  });

  it("is no second heading on a page that draws its own title", () => {
    draw(<TopPlace place="Suggestion" entries={entries} />);
    expect(byLabel("Suggestion")[0]!.props.accessibilityRole).toBeUndefined();
    expect(byLabel("More for Suggestion")).toHaveLength(1);
  });
});
