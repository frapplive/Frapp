import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo, Text, View } from "react-native";
import {
  useReducedMotion,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { HOUSE_STATES, type HouseInput } from "@repo/hooks/house-layout";
import { House } from "@/frapp/onboarding/house";
import { color } from "@/frapp/theme";
import { FrappUi } from "@/frapp/ui/provider";

const INPUT: HouseInput = {
  classes: [
    { id: "c1", name: "Fall 2025" },
    { id: "c2", name: "Fall 2026" },
  ],
  residents: [
    {
      id: "a",
      userId: "ua",
      name: "Owen Nash",
      photo: null,
      classId: "c1",
      joinedAt: "2026-09-01T00:00:00.000Z",
    },
    {
      id: "b",
      userId: "ub",
      name: "Wes Ames",
      photo: null,
      classId: "c1",
      joinedAt: "2026-11-20T00:00:00.000Z",
    },
    {
      id: "me",
      userId: "um",
      name: "Jordan Reyes",
      photo: null,
      classId: "c2",
      joinedAt: "2026-11-30T00:00:00.000Z",
    },
  ],
  invitedPending: 2,
  viewer: { memberId: "me" },
  seenAt: "2026-11-01T00:00:00.000Z",
};

/**
 * The phone's house (#6559): the same layout as web's, so this holds what
 * the phone adds: its rooms, its words, and the still house under Reduce
 * Motion. How it looks and how fast it lights are checked on a phone.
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
    return tree!;
  };
  const rooms = (kind: string) =>
    tree!.root.findAll(
      (node) =>
        node.props.testID === `room-${kind}` && typeof node.type === "string",
    );

  it("reads its counts out, from the chapter's rows", async () => {
    await draw(
      <House input={INPUT} state="lit" chapter={{ name: "Northfield" }} />,
    );
    const house = tree!.root.findByProps({ testID: "house-lit" });
    expect(house.props.accessibilityLabel).toBe(
      "The chapter's house: 3 of 5 are home",
    );
    expect(house.props.accessibilityRole).toBe("image");
  });

  it("draws a lit room per member, a dark room per invite, and your room", async () => {
    await draw(
      <House input={INPUT} state="lit" chapter={{ name: "Northfield" }} />,
    );
    expect(rooms("lit")).toHaveLength(2);
    expect(rooms("dark")).toHaveLength(2);
    expect(rooms("mine")).toHaveLength(1);
  });

  // A bid still out (#6561) is a dashed, empty room on its class's floor,
  // as web draws it, never an invite on the unlabelled floor.
  it("draws a room kept for a bid still out dashed, with no face", async () => {
    await draw(
      <House
        input={{
          ...INPUT,
          invitedPending: 0,
          residents: [
            ...INPUT.residents,
            {
              id: "out",
              name: "Hidden Name",
              photo: null,
              classId: "c2",
              joinedAt: "",
              waiting: true,
            },
          ],
        }}
        state="lit"
        chapter={{ name: "Northfield" }}
      />,
    );
    expect(rooms("waiting")).toHaveLength(1);
    expect(rooms("dark")).toHaveLength(0);
    const words = tree!.root
      .findAllByType(Text)
      .map((node) => [node.props.children].flat().join(""));
    expect(words).not.toContain("HN");
  });

  it("names each class's floor and shows initials for a member with no photo", async () => {
    await draw(
      <House input={INPUT} state="lit" chapter={{ name: "Northfield" }} />,
    );
    const words = tree!.root
      .findAllByType(Text)
      .map((node) => [node.props.children].flat().join(""));
    expect(words).toEqual(
      expect.arrayContaining(["Fall 2025", "Fall 2026", "ON", "JR"]),
    );
  });

  it.each(HOUSE_STATES)("draws the %s state", async (state) => {
    await draw(
      <House input={INPUT} state={state} chapter={{ name: "Northfield" }} />,
    );
    expect(tree!.root.findByProps({ testID: `house-${state}` })).toBeTruthy();
  });

  it("draws the gold outline in the house's gold, with nobody in it", async () => {
    await draw(<House state="outline" />);
    const house = tree!.root.findByProps({ testID: "house-outline" });
    expect(house.props.accessibilityLabel).toBe(
      "The outline of a house, empty so far",
    );
    const golden = tree!.root.findAll(
      (node) =>
        node.type === View &&
        [node.props.style]
          .flat(Infinity)
          .some((style) => style?.borderColor === color.houseGold),
    );
    expect(golden.length).toBeGreaterThan(0);
  });

  it("lets a seat kept for an invite breathe in the lit house", async () => {
    vi.mocked(withRepeat).mockClear();
    await draw(
      <House input={{ ...INPUT, viewer: { seatClassId: "c2" } }} state="lit" />,
    );
    expect(withRepeat).toHaveBeenCalledTimes(1);
  });

  it("shows a still house to someone who asked for less motion", async () => {
    vi.mocked(useReducedMotion).mockReturnValue(true);
    vi.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(true);
    vi.mocked(withTiming).mockClear();
    vi.mocked(withRepeat).mockClear();
    try {
      for (const state of HOUSE_STATES) {
        await draw(
          <House
            input={{ ...INPUT, viewer: { seatClassId: "c2" } }}
            state={state}
          />,
        );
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

  it("scales the whole house to the width it is given", async () => {
    await draw(<House input={INPUT} state="lit" width={150} />);
    const house = tree!.root.findByProps({ testID: "house-lit" });
    expect(house.props.style.width).toBe(150);
  });
});
