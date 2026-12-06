import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pressable, Text } from "react-native";

const state = vi.hoisted(() => ({
  /** What the account holds; undefined until the settings read answers. */
  account: "soft" as string | undefined,
  /** This phone's copy, and the set this run was drawn with. */
  kept: "soft",
  inForce: "soft",
  outcome: "restarting" as "restarting" | "saved" | "notSaved",
  choose: vi.fn(),
  save: vi.fn<(body: object) => Promise<undefined>>(async () => undefined),
  toast: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({
  useChapterAccent: () => null,
  useUserSettings: () => ({
    data: state.account ? { shape: state.account } : undefined,
  }),
  useUpdateUserSettings: () => ({ mutateAsync: state.save }),
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/ui/toast", () => ({ toast: state.toast }));
vi.mock("@/frapp/shape", () => ({
  readShape: () => state.kept,
  get SHAPE_IN_FORCE() {
    return state.inForce;
  },
  chooseShape: async (set: string, save: (set: string) => Promise<unknown>) => {
    state.choose(set);
    if (state.outcome !== "notSaved") await save(set);
    return state.outcome;
  },
}));

import { SHAPE_WORDS } from "@repo/validation";
import { useShapeSwitch } from "@/frapp/shell/shape-sheet";
import { FrappUi } from "@/frapp/ui/provider";

// Corners and spacing on the phone, a member's own setting (#6720).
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
    state.account = "soft";
    state.kept = "soft";
    state.inForce = "soft";
    state.outcome = "restarting";
    state.choose.mockClear();
    state.save.mockClear();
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

  const checked = () =>
    tree!.root
      .findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityRole === "radio" &&
          node.props.accessibilityState?.checked === true,
      )
      .map((node) => node.props.accessibilityLabel);

  it("lists the three sets, and nothing about buttons and fields", async () => {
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
      "Soft. Panes 20, controls 12",
      "Balanced. Panes 14, controls 8",
      "Crisp. Panes 10, controls 6",
    ]);
  });

  it("saves a picked set to the account and starts the app again", async () => {
    await draw();
    await open();
    await press(option("Balanced"));
    expect(state.choose).toHaveBeenCalledWith("balanced");
    expect(state.save).toHaveBeenCalledWith({ shape: "balanced" });
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("does nothing for the set already the account's and drawn", async () => {
    await draw();
    await open();
    await press(option("Soft"));
    expect(state.choose).not.toHaveBeenCalled();
  });

  it("checks the account's set, not this phone's copy", async () => {
    state.account = "crisp";
    await draw();
    await open();
    expect(checked()).toEqual(["Crisp. Panes 10, controls 6"]);
  });

  it("checks this phone's copy until the settings read answers", async () => {
    state.account = undefined;
    state.kept = "balanced";
    await draw();
    await open();
    expect(checked()).toEqual(["Balanced. Panes 14, controls 8"]);
  });

  it("draws a set picked on another device when it is picked here too", async () => {
    // The account has Crisp; this run was built in Soft.
    state.account = "crisp";
    await draw();
    await open();
    await press(option("Crisp"));
    expect(state.choose).toHaveBeenCalledWith("crisp");
  });

  it("saves the set in force when the account holds another", async () => {
    // Drawn in Soft; the account went to Crisp on another device. Picking
    // Soft here is a real pick, not the one already made.
    state.account = "crisp";
    await draw();
    await open();
    await press(option("Soft"));
    expect(state.choose).toHaveBeenCalledWith("soft");
    expect(state.save).toHaveBeenCalledWith({ shape: "soft" });
  });

  it("saves a pick made before the settings read answers, even this phone's own set", async () => {
    state.account = undefined;
    await draw();
    await open();
    await press(option("Soft"));
    expect(state.choose).toHaveBeenCalledWith("soft");
  });

  it("reads a set this build doesn't know as Soft", async () => {
    state.account = "sharp";
    await draw();
    await open();
    expect(checked()).toEqual(["Soft. Panes 20, controls 12"]);
  });

  it("says to reopen Frapp when it couldn't start itself again", async () => {
    state.outcome = "saved";
    await draw();
    await open();
    await press(option("Crisp"));
    expect(state.toast).toHaveBeenCalledWith({
      line: SHAPE_WORDS.restartYourself,
    });
  });

  it("says when a pick didn't save, and leaves the account's checked", async () => {
    state.outcome = "notSaved";
    await draw();
    await open();
    await press(option("Crisp"));
    expect(state.save).not.toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith({ line: SHAPE_WORDS.notSaved });
    await open();
    expect(checked()).toEqual(["Soft. Panes 20, controls 12"]);
  });
});
