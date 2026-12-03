import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pressable, Text } from "react-native";

const state = vi.hoisted(() => ({
  kept: { set: "today", roundControls: true } as {
    set: string;
    roundControls: boolean;
  },
  inForce: { set: "today", roundControls: true },
  outcome: "restarting" as "restarting" | "kept" | "notKept",
  choose: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/ui/toast", () => ({ toast: state.toast }));
vi.mock("@/frapp/shape-preview", () => ({
  readShapeChoice: () => state.kept,
  get SHAPE_IN_FORCE() {
    return state.inForce;
  },
  chooseShape: async (choice: unknown) => {
    state.choose(choice);
    return state.outcome;
  },
}));

import { SHAPE_SWITCH_WORDS } from "@repo/validation";
import { useShapeSwitch } from "@/frapp/shell/shape-sheet";
import { FrappUi } from "@/frapp/ui/provider";

// The phone's corners-and-spacing switch (#6720). Deleted with it.
function Harness() {
  const { entry, sheet } = useShapeSwitch();
  if (entry === "separator") return null;
  return (
    <>
      <Pressable accessibilityLabel="Open the switch" onPress={entry.onSelect}>
        <Text>{entry.detail}</Text>
      </Pressable>
      {sheet}
    </>
  );
}

describe("the phone's corners-and-spacing sheet", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.kept = { set: "today", roundControls: true };
    state.inForce = { set: "today", roundControls: true };
    state.outcome = "restarting";
    state.choose.mockClear();
    state.toast.mockClear();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <Harness />
        </FrappUi>,
      );
    });
  };
  const option = (startsWith: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityRole === "radio" &&
        String(node.props.accessibilityLabel).startsWith(startsWith),
    );
  const press = async (node: ReactTestInstance) => {
    await act(async () => (node.props.onPress as () => void)());
  };
  const open = () =>
    press(
      tree!.root.find(
        (node) => node.props.accessibilityLabel === "Open the switch",
      ),
    );

  it("lists the four sets, then the two shapes for buttons and fields", async () => {
    await draw();
    await open();
    const labels = tree!.root
      .findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityRole === "radio",
      )
      .map((node) => node.props.accessibilityLabel);
    expect(labels).toEqual([
      "Today. Panes 20, controls 12",
      "Tighter. Panes 14, controls 8",
      "Tightest. Panes 10, controls 6",
      "Flat. Panes 6, controls 4",
      `${SHAPE_SWITCH_WORDS.round}. ${SHAPE_SWITCH_WORDS.controls}`,
      `${SHAPE_SWITCH_WORDS.cornered}. ${SHAPE_SWITCH_WORDS.controls}`,
    ]);
  });

  it("keeps a picked set and starts the app again", async () => {
    await draw();
    await open();
    await press(option("Tighter"));
    expect(state.choose).toHaveBeenCalledWith({
      set: "tighter",
      roundControls: true,
    });
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("does nothing for the pick already kept and drawn", async () => {
    await draw();
    await open();
    await press(option("Today"));
    expect(state.choose).not.toHaveBeenCalled();
  });

  it("after a pick it couldn't restart for, builds on it and can undo it", async () => {
    state.outcome = "kept";
    await draw();
    await open();
    await press(option(SHAPE_SWITCH_WORDS.cornered));
    expect(state.toast).toHaveBeenCalledWith({
      line: SHAPE_SWITCH_WORDS.restartYourself,
    });
    // The next pick keeps the cornered controls just picked.
    await open();
    await press(option("Flat"));
    expect(state.choose).toHaveBeenLastCalledWith({
      set: "flat",
      roundControls: false,
    });
    // Going back to today's set and shapes is written, not skipped.
    await open();
    await press(option("Today"));
    await open();
    await press(option(SHAPE_SWITCH_WORDS.round));
    expect(state.choose).toHaveBeenLastCalledWith({
      set: "today",
      roundControls: true,
    });
  });

  it("tries again for a pick kept but never drawn", async () => {
    state.kept = { set: "flat", roundControls: true };
    await draw();
    await open();
    await press(option("Flat"));
    expect(state.choose).toHaveBeenCalledWith({
      set: "flat",
      roundControls: true,
    });
  });

  it("says when a pick couldn't be kept, and leaves the kept one checked", async () => {
    state.outcome = "notKept";
    await draw();
    await open();
    await press(option("Tightest"));
    expect(state.toast).toHaveBeenCalledWith({
      line: SHAPE_SWITCH_WORDS.notKept,
    });
    await open();
    expect(option("Today").props.accessibilityState).toEqual({
      checked: true,
    });
  });
});
