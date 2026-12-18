import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StyleSheet, Text } from "react-native";

vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
}));
vi.mock("../../chat/system-avatar", () => ({ systemAvatar: () => 1 }));

import { FrappUi } from "../../ui/provider";
import { JoinFrame } from "./join-frame";

/**
 * The onboarding frame fits the screen (Paul, 2026-12-18): the house takes
 * the height the words and the sheet leave it, and is seen once they are
 * measured. A screen with no heading (a failed read's error card) still
 * shows its house, and a house that is the screen's content is always drawn.
 */
describe("the phone's onboarding frame", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  function draw(props: Partial<Parameters<typeof JoinFrame>[0]> = {}) {
    act(() => {
      tree = create(
        <FrappUi>
          <JoinFrame
            label="Test"
            heading={null}
            house={(width, height) => (
              <Text testID="drawn">{`${width}x${height}`}</Text>
            )}
            panel={<Text>Ways in</Text>}
            {...props}
          />
        </FrappUi>,
      );
    });
  }
  const layout = (height: number) => ({
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
  });
  /** Lays out the screen and each part, as the phone would. */
  function lay(view: number, part: number) {
    const measured = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        typeof node.props.onLayout === "function",
    );
    act(() => {
      for (const node of measured) {
        // An empty part (no heading) lays out at no height at all.
        node.props.onLayout(
          layout(
            node.props.onContentSizeChange
              ? view
              : node.props.children == null
                ? 0
                : part,
          ),
        );
      }
    });
  }
  const slot = () =>
    tree!.root.findAll(
      (node) =>
        node.props.testID === "join-frame-house" &&
        typeof node.type === "string",
    )[0]!;
  const seen = () => StyleSheet.flatten(slot().props.style).opacity !== 0;
  const drawn = () =>
    tree!.root.findAll(
      (node) => node.props.testID === "drawn" && typeof node.type === "string",
    );

  it("shows the house on a screen with no heading once the sheet is measured", () => {
    draw();
    expect(seen()).toBe(false);
    lay(800, 200);
    expect(seen()).toBe(true);
    expect(drawn()).toHaveLength(1);
  });

  it("steps the house aside when too little height is left", () => {
    draw();
    lay(800, 700);
    expect(drawn()).toHaveLength(0);
  });

  it("always draws a house that is the screen's content, whole", () => {
    draw({ keepHouse: true });
    expect(seen()).toBe(true);
    lay(800, 700);
    expect(drawn()).toHaveLength(1);
    expect(screenTextOf()).toContain("Infinity");
  });

  const screenTextOf = () =>
    drawn()
      .map((node) => String(node.props.children))
      .join(" ");
});
