import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WhoChoice } from "@repo/hooks/event-who-choices";
import { color } from "@repo/theme/phone";
import { WhoFinder } from "./who-finder";
import { flatStyle } from "@/test/flat-style";

/**
 * The phone finder's lines (2026-12-17, Paul: "adding photos or role colors
 * or name colors might add to the experience"): a face or a set's mark, the
 * name in its colour with the person's title, and the whole line the press.
 */
const CHOICES: WhoChoice[] = [
  {
    kind: "role",
    id: "rush",
    name: "Rush Chair",
    detail: "3 people",
    mark: "role",
    color: "#3b82f6",
  },
  {
    kind: "person",
    id: "u-sam",
    name: "Sam Lee",
    look: { src: null, tint: null, color: "#ef4444", title: "Treasurer" },
  },
];

let tree: ReactTestRenderer | null = null;
afterEach(() => {
  act(() => tree?.unmount());
  tree = null;
});

describe("the phone WhoFinder's lines", () => {
  it("names a person in their colour with their title, and ticks on a press of the line", () => {
    const onToggle = vi.fn();
    act(() => {
      tree = create(
        <WhoFinder
          label="People"
          choices={CHOICES}
          loading={false}
          picked={(choice) => choice.id === "rush"}
          onToggle={onToggle}
        />,
      );
    });
    const lines = tree!.root.findAll(
      (node) =>
        node.props.accessibilityRole === "checkbox" &&
        typeof node.props.onPress === "function",
    );
    const sam = lines.find(
      (node) => node.props.accessibilityLabel === "Sam Lee",
    )!;
    const rush = lines.find(
      (node) => node.props.accessibilityLabel === "Rush Chair",
    )!;
    expect(rush.props.accessibilityState).toEqual({ checked: true });
    expect(sam.props.accessibilityState).toEqual({ checked: false });
    const texts = sam.findAllByType(Text).map((node) => node.props);
    const name = texts.find((props) => props.children === "Sam Lee")!;
    expect(flatStyle(name.style).color).toBe("#ef4444");
    expect(texts.some((props) => props.children === "Treasurer")).toBe(true);
    act(() => sam.props.onPress());
    expect(onToggle).toHaveBeenCalledWith(CHOICES[1], true);
  });

  it("fills the picked line, and greys one that can't be changed", () => {
    act(() => {
      tree = create(
        <WhoFinder
          label="People"
          choices={CHOICES}
          loading={false}
          picked={() => true}
          held={(choice) => choice.id === "u-sam"}
          onToggle={() => undefined}
        />,
      );
    });
    const drawn = (label: string) => {
      const line = tree!.root.find(
        (node) =>
          node.props.accessibilityLabel === label &&
          typeof node.props.style === "function",
      );
      return {
        state: line.props.accessibilityState,
        frame: flatStyle(line.props.style({ pressed: false })),
        name: flatStyle(
          line
            .findAllByType(Text)
            .find((node) => node.props.children === label)!.props.style,
        ).color,
      };
    };
    const rush = drawn("Rush Chair");
    const sam = drawn("Sam Lee");
    expect(rush.state).toEqual({ checked: true });
    expect(rush.frame.backgroundColor).toBe(color.fillActive);
    expect(sam.state).toEqual({ checked: true, disabled: true });
    expect(sam.frame.backgroundColor).not.toBe(color.fillActive);
    expect(sam.name).toBe(color.textOff);
    expect(rush.name).not.toBe(color.textOff);
  });

  it("draws the Everyone line like the others, with the chapter's mark", () => {
    const onToggle = vi.fn();
    act(() => {
      tree = create(
        <WhoFinder
          label="Who"
          choices={CHOICES}
          loading={false}
          picked={() => false}
          onToggle={() => undefined}
          everyone={{ label: "Everyone invited", on: true, onToggle }}
        />,
      );
    });
    const everyone = tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "checkbox" &&
        typeof node.props.onPress === "function" &&
        node.props.accessibilityLabel === "Everyone invited",
    );
    expect(everyone.props.accessibilityState).toEqual({ checked: true });
    expect(
      everyone.findAll((node) => node.props.symbol === "everyone").length,
    ).toBeGreaterThan(0);
    act(() => everyone.props.onPress());
    expect(onToggle).toHaveBeenCalledWith(false);
  });
});
