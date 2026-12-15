import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo, BackHandler, Text } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { CONTROL_WORDS, UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { FrappUi } from "@/frapp/ui/provider";
import { QuickActions, Sheet } from "@/frapp/ui/sheet";

/**
 * The phone's sheet (#6446): a short solid layer over the screen, drawn in
 * the provider's layer, closed by a tap outside or Android's back.
 */
describe("Sheet", () => {
  let tree: ReactTestRenderer | undefined;
  const back = vi.mocked(BackHandler.addEventListener);
  beforeEach(() => back.mockClear());
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (open: boolean, onClose = vi.fn()) => {
    const ui = (
      <FrappUi>
        <Text>The screen</Text>
        <Sheet open={open} onClose={onClose} label="New">
          <QuickActions
            actions={[
              {
                key: "event",
                label: "New event",
                symbol: "event",
                onPress: vi.fn(),
              },
            ]}
          />
        </Sheet>
      </FrappUi>
    );
    await act(async () => {
      if (tree) tree.update(ui);
      else tree = create(ui);
    });
    return onClose;
  };
  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === label,
    );

  it("draws nothing while closed, and holds no back button", async () => {
    await draw(false);
    expect(labelled("New")).toHaveLength(0);
    expect(back).not.toHaveBeenCalled();
  });

  it("opens over the screen, in the provider's layer, and says what it is", async () => {
    await draw(true);
    const [sheet] = labelled("New");
    expect(sheet?.props.accessibilityViewIsModal).toBe(true);
    expect(sheet?.props.entering).toMatchObject({ animation: "SlideInDown" });
    expect(labelled("New event")).toHaveLength(1);
    // In the host's layer, over the screen, not in place under the screen
    // that opened it (where a scroll view or a row would clip it).
    const layer = tree!.root.findByProps({ testID: "layer" });
    expect(
      layer.findAll((node) => node.props.accessibilityLabel === "New"),
    ).not.toHaveLength(0);
    const screen = tree!.root.findByProps({ testID: "layer-host-screen" });
    expect(
      screen.findAll((node) => node.props.accessibilityLabel === "New"),
    ).toHaveLength(0);
    expect(
      screen.findAll((node) => node.props.children === "The screen"),
    ).not.toHaveLength(0);
  });

  it("hides the screen under it from a screen reader, and gives it back on close", async () => {
    await draw(true);
    const screen = () =>
      tree!.root.findByProps({ testID: "layer-host-screen" });
    expect(screen().props.accessibilityElementsHidden).toBe(true);
    expect(screen().props.importantForAccessibility).toBe(
      "no-hide-descendants",
    );
    await draw(false);
    expect(screen().props.accessibilityElementsHidden).toBe(false);
    expect(screen().props.importantForAccessibility).toBe("auto");
  });

  it("keeps its one back subscription when its owner re-renders, so the layer opened last still answers first", async () => {
    await draw(true, vi.fn());
    const latest = await draw(true, vi.fn());
    const subscriptions = back.mock.calls.filter(
      ([name]) => name === "hardwareBackPress",
    );
    expect(subscriptions).toHaveLength(1);
    // The one handler calls the newest onClose.
    (subscriptions[0]![1] as () => boolean)();
    expect(latest).toHaveBeenCalledTimes(1);
  });

  it("fades in place instead of sliding when the member asked for less motion", async () => {
    vi.mocked(useReducedMotion).mockReturnValue(true);
    vi.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(true);
    await draw(true);
    expect(labelled("New")[0]?.props.entering).toMatchObject({
      animation: "FadeIn",
    });
    vi.mocked(useReducedMotion).mockReturnValue(false);
    vi.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  });

  it("closes by a tap outside it", async () => {
    const onClose = await draw(true);
    act(() => labelled(CONTROL_WORDS.close)[0]!.props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes by Android's back button, which goes no further", async () => {
    const onClose = await draw(true);
    const handler = back.mock.calls.find(
      ([name]) => name === "hardwareBackPress",
    )?.[1] as (() => boolean) | undefined;
    expect(handler?.()).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("leaves the layer when it closes", async () => {
    await draw(true);
    await draw(false);
    expect(labelled("New")).toHaveLength(0);
    expect(labelled("New event")).toHaveLength(0);
  });
});

/**
 * A titled sheet's body scrolls when it outgrows the sheet (a long role
 * list stood cut off), and one holding a short form asks before a close
 * throws the typing away, with no Done to lose it by.
 */
describe("Sheet's body and its form", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (props: {
    scrolls?: boolean;
    changed?: boolean;
    onClose?: () => void;
  }) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <Sheet
            open
            title="Edit"
            onClose={props.onClose ?? vi.fn()}
            scrolls={props.scrolls}
            changed={props.changed}
          >
            <Text>Body</Text>
          </Sheet>
        </FrappUi>,
      );
    });
  };
  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === label,
    );

  it("scrolls its body unless the body scrolls itself", async () => {
    await draw({});
    expect(
      tree!.root.findAllByProps({ testID: "sheet-body" }),
    ).not.toHaveLength(0);
    // A sheet that is no form keeps its Done.
    expect(
      tree!.root.findAll((node) => node.props.label === "Done"),
    ).not.toHaveLength(0);
    act(() => tree!.unmount());
    await draw({ scrolls: false });
    expect(tree!.root.findAllByProps({ testID: "sheet-body" })).toHaveLength(0);
  });

  it("asks before a tap outside throws away a changed form, and has no Done", async () => {
    const onClose = vi.fn();
    await draw({ changed: true, onClose });
    expect(
      tree!.root.findAll((node) => node.props.label === "Done"),
    ).toHaveLength(0);
    act(() => labelled(CONTROL_WORDS.close)[0]!.props.onPress());
    expect(onClose).not.toHaveBeenCalled();
    const discard = tree!.root.findAll(
      (node) =>
        node.props.label === UNSAVED_CHANGES_WORDS.discard &&
        typeof node.props.onPress === "function",
    )[0];
    act(() => discard!.props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes an unchanged form at once", async () => {
    const onClose = vi.fn();
    await draw({ changed: false, onClose });
    act(() => labelled(CONTROL_WORDS.close)[0]!.props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
