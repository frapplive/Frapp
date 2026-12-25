import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

const window = vi.hoisted(() => ({ fontScale: 1 }));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    useWindowDimensions: () => ({
      ...reactNativeStub.useWindowDimensions(),
      fontScale: window.fontScale,
    }),
  };
});
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { composerAnatomy } from "@repo/theme/phone";
import { flatStyle } from "@/test/flat-style";
import { DropWords } from "./drop-words";
import { FrappUi } from "./provider";

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  window.fontScale = 1;
});

const draw = (props: Partial<Parameters<typeof DropWords>[0]> = {}) => {
  act(() => {
    tree = create(
      <FrappUi>
        <DropWords value="" empty placeholder="Message #general" {...props} />
      </FrappUi>,
    );
  });
  return tree!.root.findAll(
    (node) => (node.type as unknown) === "TextInput",
  )[0]!;
};
const placeholder = () =>
  tree!.root.findAll(
    (node) =>
      typeof node.type === "string" && node.props.testID === "drop-placeholder",
  );

describe("the words in the bar", () => {
  it("grows to its tallest, then scrolls", () => {
    expect(flatStyle(draw().props.style).maxHeight).toBe(
      composerAnatomy.fieldMax,
    );
  });

  // The box's tallest was a fixed height, so at the phone's largest text
  // sizes it showed barely a line before it scrolled (#8045 review).
  it("grows taller at a larger text size, short of the whole screen", () => {
    window.fontScale = 1.3;
    expect(flatStyle(draw().props.style).maxHeight).toBeCloseTo(
      composerAnatomy.fieldMax * 1.3,
    );
    act(() => tree!.unmount());
    window.fontScale = 3;
    expect(flatStyle(draw().props.style).maxHeight).toBe(
      composerAnatomy.fieldMax * 1.5,
    );
  });

  it("names the field by its placeholder, drawn only while it is empty and open", () => {
    expect(draw().props.accessibilityLabel).toBe("Message #general");
    expect(placeholder()).toHaveLength(1);
    act(() => tree!.unmount());
    draw({ value: "hi", empty: false });
    expect(placeholder()).toHaveLength(0);
    act(() => tree!.unmount());
    // Waiting for its send, an empty box doesn't ask for words.
    expect(draw({ locked: true }).props.editable).toBe(false);
    expect(placeholder()).toHaveLength(0);
  });
});
