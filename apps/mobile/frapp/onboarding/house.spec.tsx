import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo, Text } from "react-native";
import {
  useReducedMotion,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

const visitor = vi.hoisted(() => ({ accent: null as unknown }));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => visitor.accent }));

import { HOUSE_STATES, type HouseCounts } from "@repo/validation/house";
import { House } from "@/frapp/onboarding/house";
import { accent as gold } from "@/frapp/theme";
import { FrappUi } from "@/frapp/ui/provider";

const COUNTS: HouseCounts = { home: 30, total: 47, yours: "home" };
const SEAT: HouseCounts = { ...COUNTS, yours: "seat" };
const CHAPTER = { name: "Northfield" };

/**
 * What the phone adds to the shared drawing (`house.spec.ts` in
 * `@repo/validation` holds where everything goes): its words, its mark, its
 * size, and the still house under Reduce Motion.
 */
describe("House on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async (node: React.ReactElement) => {
    await act(async () => {
      tree = create(<FrappUi>{node}</FrappUi>);
    });
  };
  const house = (state: string) =>
    tree!.root.findByProps({ testID: `house-${state}` });
  const words = () =>
    tree!.root.findAllByType(Text).map((node) => node.props.children);

  it("tells its count in words", async () => {
    await draw(<House counts={COUNTS} state="lit" chapter={CHAPTER} />);
    expect(house("lit").props.accessibilityLabel).toBe(
      "The chapter's house: 30 of 47 are home",
    );
  });

  it.each(HOUSE_STATES)("draws the %s state", async (state) => {
    await draw(<House counts={COUNTS} state={state} chapter={CHAPTER} />);
    expect(house(state)).toBeTruthy();
  });

  it("has the chapter's mark over the door, and none on an empty house", async () => {
    await draw(<House counts={COUNTS} state="lit" chapter={CHAPTER} />);
    expect(words().flat()).toHaveLength(1);
    act(() => tree!.unmount());
    await draw(<House state="empty" />);
    expect(words()).toEqual([]);
  });

  it("paints its door in its own chapter's colour when it has one", async () => {
    await draw(
      <House
        counts={COUNTS}
        state="lit"
        chapter={{ ...CHAPTER, accent: "#7c5cff" }}
      />,
    );
    expect(
      tree!.root.findAll(({ props }) => props.fill === "#7C5CFF").length,
    ).toBeGreaterThan(0);
  });

  it("is Frapp's gold for a chapter with no colour, never the visitor's own chapter's", async () => {
    const violet = { ...gold, primary: "#7C5CFF" };
    const fills = () =>
      tree!.root.findAll(({ props }) => props.fill === violet.primary).length;
    visitor.accent = violet;
    try {
      await draw(<House counts={COUNTS} state="lit" chapter={CHAPTER} />);
      expect(fills()).toBeGreaterThan(0);
      act(() => tree!.unmount());
      await draw(
        <House
          counts={COUNTS}
          state="lit"
          chapter={{ ...CHAPTER, accent: null }}
        />,
      );
      expect(fills()).toBe(0);
    } finally {
      visitor.accent = null;
    }
  });

  it("lets the window kept for you breathe", async () => {
    vi.mocked(withRepeat).mockClear();
    await draw(<House counts={SEAT} state="lit" />);
    expect(withRepeat).toHaveBeenCalledTimes(1);
  });

  it("shows a still house to someone who asked for less motion", async () => {
    vi.mocked(useReducedMotion).mockReturnValue(true);
    vi.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(true);
    vi.mocked(withTiming).mockClear();
    vi.mocked(withRepeat).mockClear();
    try {
      for (const state of HOUSE_STATES) {
        await draw(<House counts={SEAT} state={state} />);
        act(() => tree?.unmount());
        tree = undefined;
      }
      expect(withTiming).not.toHaveBeenCalled();
      expect(withRepeat).not.toHaveBeenCalled();
    } finally {
      vi.mocked(useReducedMotion).mockReturnValue(false);
      vi.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(
        false,
      );
    }
  });

  it("scales the whole house to the width, or to a shorter height", async () => {
    await draw(<House counts={COUNTS} state="lit" width={180} />);
    expect(house("lit").props.style).toMatchObject({ width: 180, height: 125 });
    act(() => tree!.unmount());
    await draw(<House counts={COUNTS} state="lit" width={360} height={125} />);
    expect(house("lit").props.style).toMatchObject({ width: 180, height: 125 });
  });
});
