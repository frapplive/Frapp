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

import { size } from "../theme";
import { FrappUi } from "./provider";
import { WriteBox } from "./write-box";

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  window.fontScale = 1;
});

const flat = (style: unknown): Record<string, unknown> =>
  Array.isArray(style)
    ? Object.assign({}, ...style.map(flat))
    : style && typeof style === "object"
      ? (style as Record<string, unknown>)
      : {};

function tallest(layout: "row" | "tall") {
  act(() => {
    tree = create(
      <FrappUi>
        <WriteBox
          layout={layout}
          value=""
          onChange={() => undefined}
          placeholder="Add a note"
          label="Add a note"
          maxLength={100}
          send={null}
        />
      </FrappUi>,
    );
  });
  const field = tree!.root.findAll(
    (node) =>
      typeof node.type === "string" &&
      node.props.accessibilityLabel === "Add a note",
  )[0]!;
  return flat(field.props.style).maxHeight;
}

// The box's tallest was a fixed height, so at the phone's largest text
// sizes it showed barely a line before it scrolled (#8045 review).
describe("the write box", () => {
  it.each([
    ["row", size.fieldArea],
    ["tall", size.fieldAreaTall],
  ] as const)("grows to its tallest in the %s layout", (layout, most) => {
    expect(tallest(layout)).toBe(most);
  });

  it("grows taller at a larger text size, so the same lines still fit", () => {
    window.fontScale = 2;
    expect(tallest("row")).toBe(size.fieldArea * 2);
  });

  it("never grows shorter at a smaller text size", () => {
    window.fontScale = 0.8;
    expect(tallest("row")).toBe(size.fieldArea);
  });
});
