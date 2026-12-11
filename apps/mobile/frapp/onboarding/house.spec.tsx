import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Text, View } from "react-native";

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

  it("scales the whole house to the width it is given", async () => {
    await draw(<House input={INPUT} state="lit" width={150} />);
    const house = tree!.root.findByProps({ testID: "house-lit" });
    expect(house.props.style.width).toBe(150);
  });
});
