import { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The bullet box (#7288), web's `BulletBox`: Return splits a line at the
 * caret, Backspace at a line's start joins it up, and a pasted block becomes
 * a bullet a line. The rules are `@repo/validation`'s, specified there; these
 * pin that the phone's lines call them.
 */
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useCurrentChapter: () => ({ data: undefined }),
}));

import { BulletBox } from "@/frapp/ui/bullet-box";
import { FrappUi } from "@/frapp/ui/provider";

describe("the bullet box", () => {
  let tree: ReactTestRenderer | undefined;
  let text = "";
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  function Held({ start }: { start: string }) {
    const [value, setValue] = useState(start);
    text = value;
    return (
      <BulletBox
        value={value}
        onChange={setValue}
        label="In short"
        placeholder="A line every member reads first"
      />
    );
  }

  const draw = async (start: string) => {
    text = start;
    await act(async () => {
      tree = create(
        <FrappUi>
          <Held start={start} />
        </FrappUi>,
      );
    });
  };
  const lines = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "TextInput");
  const caretAt = async (index: number, at: number) =>
    act(async () =>
      lines()[index]!.props.onSelectionChange({
        nativeEvent: { selection: { start: at, end: at } },
      }),
    );

  it("draws a line for each bullet, and one empty line with its placeholder", async () => {
    await draw("Formal moves.\nKitchen crews.");
    expect(lines().map((line) => line.props.value)).toEqual([
      "Formal moves.",
      "Kitchen crews.",
    ]);
    act(() => tree!.unmount());
    await draw("");
    expect(lines()).toHaveLength(1);
    expect(lines()[0]!.props.placeholder).toBe(
      "A line every member reads first",
    );
  });

  it("splits the line at the caret on Return", async () => {
    await draw("Formal moves");
    await caretAt(0, 6);
    await act(async () => lines()[0]!.props.onSubmitEditing());
    expect(lines().map((line) => line.props.value)).toEqual([
      "Formal",
      " moves",
    ]);
    expect(text).toBe("Formal\nmoves");
  });

  it("starts an empty bullet under the last one without changing the text", async () => {
    await draw("Formal moves");
    await caretAt(0, "Formal moves".length);
    await act(async () => lines()[0]!.props.onSubmitEditing());
    expect(lines()).toHaveLength(2);
    expect(text).toBe("Formal moves");
    await act(async () => lines()[1]!.props.onChangeText("Kitchen crews"));
    expect(text).toBe("Formal moves\nKitchen crews");
  });

  it("joins a line to the one above on Backspace at its start, and not elsewhere", async () => {
    await draw("Formal\nmoves");
    await caretAt(1, 2);
    await act(async () =>
      lines()[1]!.props.onKeyPress({ nativeEvent: { key: "Backspace" } }),
    );
    expect(lines()).toHaveLength(2);
    await caretAt(1, 0);
    await act(async () =>
      lines()[1]!.props.onKeyPress({ nativeEvent: { key: "Backspace" } }),
    );
    expect(lines().map((line) => line.props.value)).toEqual(["Formalmoves"]);
    expect(text).toBe("Formalmoves");
  });

  it("makes a pasted block a bullet a line, markers taken off", async () => {
    await draw("");
    await act(async () =>
      lines()[0]!.props.onChangeText("- Formal moves\n- Kitchen crews"),
    );
    expect(lines().map((line) => line.props.value)).toEqual([
      "Formal moves",
      "Kitchen crews",
    ]);
    expect(text).toBe("Formal moves\nKitchen crews");
  });
});
