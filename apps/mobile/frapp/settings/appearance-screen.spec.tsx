import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Text } from "react-native";

const state = vi.hoisted(() => ({
  /** What the account holds; undefined until the settings read answers. */
  account: "soft" as string | undefined,
  /** This phone's copy, and the set this run was drawn with. */
  kept: "soft",
  inForce: "soft",
  outcome: "restarting" as "restarting" | "saved" | "notSaved",
  /** Held open by a test that presses twice before the first pick ends. */
  hold: null as Promise<void> | null,
  choose: vi.fn(),
  save: vi.fn<(body: object) => Promise<undefined>>(async () => undefined),
  toast: vi.fn(),
  back: vi.fn(),
}));

vi.mock("expo-router", () => ({ useRouter: () => ({ back: state.back }) }));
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
vi.mock("@/frapp/ui/toast", () => ({
  toast: state.toast,
  errorToast: (said: object) => state.toast({ ...said, tone: "error" }),
}));
vi.mock("@repo/theme/phone-density", () => ({
  readShape: () => state.kept,
  get SHAPE_IN_FORCE() {
    return state.inForce;
  },
}));
vi.mock("@/frapp/shape", () => ({
  chooseShape: async (set: string, save: (set: string) => Promise<unknown>) => {
    state.choose(set);
    if (state.hold) await state.hold;
    if (state.outcome === "notSaved") throw new TypeError("Failed to fetch");
    await save(set);
    return state.outcome;
  },
}));

import { radius, shapeSets } from "@repo/theme/tokens";
import { SHAPE_WORDS } from "@repo/validation";
import { AppearanceScreen } from "@/frapp/settings/appearance-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { flatStyle } from "@/test/flat-style";

const NAMES = {
  soft: "Comfortable, The most room",
  balanced: "Standard, A little tighter",
  crisp: "Compact, The most on screen",
} as const;

// Appearance on the phone: a member's own corners and spacing (#6720).
describe("the phone's Appearance screen", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.account = "soft";
    state.kept = "soft";
    state.inForce = "soft";
    state.outcome = "restarting";
    state.hold = null;
    state.choose.mockClear();
    state.save.mockClear();
    state.toast.mockClear();
    state.back.mockClear();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <AppearanceScreen />
        </FrappUi>,
      );
    });
  };
  const rows = () =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityRole === "radio" &&
        Object.values(NAMES).includes(node.props.accessibilityLabel),
    );
  const row = (startsWith: string) =>
    rows().find((node) =>
      String(node.props.accessibilityLabel).startsWith(startsWith),
    )!;
  const press = async (node: ReactTestInstance) => {
    await act(async () => (node.props.onPress as () => void)());
  };
  const picked = () =>
    rows()
      .filter((node) => node.props.accessibilityState?.checked === true)
      .map((node) => node.props.accessibilityLabel);

  it("is named Appearance once, with a way back to Profile (3F10)", async () => {
    await draw();
    // Its small top, once it has scrolled away, is only for the eye.
    const titles = tree!.root
      .findAllByType(Text)
      .filter((node) => node.props.accessibilityRole === "header")
      .map((node) => [node.props.children].flat().join(""));
    expect(titles).toEqual(["Appearance"]);
    await press(
      tree!.root.find(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityLabel === "Back to Profile",
      ),
    );
    expect(state.back).toHaveBeenCalledTimes(1);
  });

  it("lists the three sets under their heading, each with its line, and says a pick restarts Frapp", async () => {
    await draw();
    expect(rows().map((node) => node.props.accessibilityLabel)).toEqual(
      Object.values(NAMES),
    );
    // One radio group, named, of radios a screen reader hears checked or not.
    const groups = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "radiogroup",
    );
    expect(groups.map((node) => node.props.accessibilityLabel)).toEqual([
      SHAPE_WORDS.title,
    ]);
    expect(
      rows().map((node) => node.props.accessibilityState?.checked),
    ).toEqual([true, false, false]);
    const words = tree!.root
      .findAllByType(Text)
      .map((node) => [node.props.children].flat().join(""));
    expect(words).toContain(SHAPE_WORDS.title);
    expect(words).toContain(SHAPE_WORDS.restarts);
  });

  it("draws each set in its own spacing and everyone's corners, whatever set is in force", async () => {
    state.account = "crisp";
    state.inForce = "crisp";
    await draw();
    const widths = new Set<unknown>();
    for (const set of ["soft", "balanced", "crisp"] as const) {
      const preview = tree!.root.find(
        (node) =>
          typeof node.type === "string" &&
          node.props.testID === `shape-preview-${set}`,
      );
      const { size } = shapeSets[set];
      const style = flatStyle(preview.props.style);
      expect(style).toMatchObject({
        borderRadius: radius.pane,
        padding: size.screenInset,
        gap: size.paneGap,
      });
      widths.add(style.width);
      const [button, field] = preview.children as ReactTestInstance[];
      expect(flatStyle(button!.props.style).borderRadius).toBe(radius.button);
      expect(flatStyle(field!.props.style).borderRadius).toBe(radius.field);
    }
    // One width, so the three names start on one edge.
    expect(widths.size).toBe(1);
  });

  it("saves a picked set to the account and starts the app again", async () => {
    await draw();
    await press(row("Standard"));
    expect(state.choose).toHaveBeenCalledWith("balanced");
    expect(state.save).toHaveBeenCalledWith({ shape: "balanced" });
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("does nothing for the set already the account's and drawn", async () => {
    await draw();
    await press(row("Comfortable"));
    expect(state.choose).not.toHaveBeenCalled();
  });

  it("takes one pick at a time while a save is in flight", async () => {
    let release = () => {};
    state.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    await draw();
    await press(row("Standard"));
    await press(row("Compact"));
    expect(state.choose.mock.calls).toEqual([["balanced"]]);
    await act(async () => release());
    // Once it has ended, a pick is taken again.
    state.hold = null;
    await press(row("Compact"));
    expect(state.choose.mock.calls).toEqual([["balanced"], ["crisp"]]);
  });

  it("marks the account's set, not this phone's copy", async () => {
    state.account = "crisp";
    await draw();
    expect(picked()).toEqual([NAMES.crisp]);
  });

  it("draws one check, on the member's pick", async () => {
    state.account = "balanced";
    await draw();
    const checks = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" && node.props.testID === "radio-checked",
    );
    expect(checks).toHaveLength(1);
    // It is the picked row's own: the row after Soft's, before Crisp's.
    const order = tree!.root
      .findAll(
        (node) =>
          typeof node.type === "string" &&
          (node.props.testID === "radio-checked" ||
            String(node.props.testID).startsWith("shape-preview-")),
      )
      .map((node) => node.props.testID);
    expect(order).toEqual([
      "shape-preview-soft",
      "shape-preview-balanced",
      "radio-checked",
      "shape-preview-crisp",
    ]);
  });

  it("marks this phone's copy until the settings read answers", async () => {
    state.account = undefined;
    state.kept = "balanced";
    await draw();
    expect(picked()).toEqual([NAMES.balanced]);
  });

  it("draws a set picked on another device when it is picked here too", async () => {
    // The account has Crisp; this run was built in Soft.
    state.account = "crisp";
    await draw();
    await press(row("Compact"));
    expect(state.choose).toHaveBeenCalledWith("crisp");
  });

  it("saves the set in force when the account holds another", async () => {
    // Drawn in Soft; the account went to Crisp on another device. Picking
    // Soft here is a real pick, not the one already made.
    state.account = "crisp";
    await draw();
    await press(row("Comfortable"));
    expect(state.choose).toHaveBeenCalledWith("soft");
    expect(state.save).toHaveBeenCalledWith({ shape: "soft" });
  });

  it("saves a pick made before the settings read answers, even this phone's own set", async () => {
    state.account = undefined;
    await draw();
    await press(row("Comfortable"));
    expect(state.choose).toHaveBeenCalledWith("soft");
  });

  it("reads a set this build doesn't know as Soft", async () => {
    state.account = "sharp";
    await draw();
    expect(picked()).toEqual([NAMES.soft]);
  });

  it("says to reopen Frapp when it couldn't start itself again", async () => {
    state.outcome = "saved";
    await draw();
    await press(row("Compact"));
    expect(state.toast).toHaveBeenCalledWith({
      line: SHAPE_WORDS.restartYourself,
    });
  });

  it("says when a pick didn't save, and leaves the account's marked", async () => {
    state.outcome = "notSaved";
    await draw();
    await press(row("Compact"));
    expect(state.save).not.toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        tone: "error",
        line: `${SHAPE_WORDS.notSaved} No connection.`,
      }),
    );
    expect(picked()).toEqual([NAMES.soft]);
  });
});
