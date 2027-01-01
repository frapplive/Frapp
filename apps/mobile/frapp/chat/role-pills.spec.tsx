import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  members: [
    { user_id: "u1", display_name: "Alex Chen" },
    { user_id: "u2", display_name: "Bob Diaz" },
  ] as { user_id: string; display_name: string }[],
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@repo/hooks/use-class-words", () => ({
  useClassWords: () => ({
    classTerm: "Pledge class",
    orderTerm: "Fraternal order",
  }),
}));
vi.mock("@repo/hooks/event-who-choices", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-who-choices")>()),
  useWhoChoices: () => ({
    choices: state.members.map((m) => ({
      kind: "person" as const,
      id: m.user_id,
      name: m.display_name,
    })),
    memberCount: state.members.length,
    nameOf: (_kind: string, id: string) =>
      state.members.find((m) => m.user_id === id)?.display_name ?? id,
    loading: false,
    failed: false,
  }),
  useWhoLooks: () => () => undefined,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useMembers: () => ({ data: state.members, isLoading: false }),
  useMemberDisplayNames: () => ({
    byId: new Map(state.members.map((m) => [m.user_id, m.display_name])),
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

import { CHANNEL_EDIT_WORDS, type ChannelAccessPill } from "@repo/hooks";
import {
  CHANNEL_ACCESS_EVERYONE,
  type ChannelAccessOption,
} from "@repo/hooks/channel-access";
import { Chip } from "@repo/ui/phone/chip";
import { RolePills } from "@/frapp/chat/role-pills";
import { Face } from "@repo/ui/phone/face";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const OPTIONS: ChannelAccessOption[] = [
  {
    entry: "role:r1",
    kind: "role",
    id: "r1",
    name: "Cabinet",
    color: "#5B8DEF",
    tier_id: null,
    user_ids: ["u1"],
  },
  {
    entry: "role:r2",
    kind: "role",
    id: "r2",
    name: "Treasurer",
    color: "#3BA55C",
    tier_id: null,
    user_ids: ["u2"],
  },
];

describe("RolePills on the phone (#8451)", () => {
  let tree: ReactTestRenderer | undefined;

  beforeEach(() => {
    state.members = [
      { user_id: "u1", display_name: "Alex Chen" },
      { user_id: "u2", display_name: "Bob Diaz" },
    ];
  });

  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const pressable = (label: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === label,
    );

  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityLabel === label,
    );

  it("opens WhoFinder in place and adds a person when ticked", async () => {
    const onChange = vi.fn();
    const pills: ChannelAccessPill[] = [
      { entry: "role:r1", kind: "role", name: "Cabinet", color: "#5B8DEF" },
    ];
    await act(async () => {
      tree = create(
        <FrappUi>
          <RolePills
            question="see"
            pills={pills}
            options={OPTIONS}
            everyone={false}
            onChange={onChange}
          />
        </FrappUi>,
      );
    });
    await act(async () =>
      pressable(CHANNEL_EDIT_WORDS.addTo("see")).props.onPress(),
    );
    expect(pressable("Bob Diaz")).toBeTruthy();
    await act(async () => pressable("Bob Diaz").props.onPress());
    expect(onChange).toHaveBeenCalledWith(["role:r1", "user:u2"]);
  });

  it("leaves a pill a pill while its cross is away", async () => {
    const at = (disabled: boolean) => (
      <FrappUi>
        <RolePills
          question="see"
          pills={[
            { entry: "role:r1", kind: "role", name: "Cabinet", color: null },
            { entry: "role:r2", kind: "role", name: "Treasurer", color: null },
          ]}
          options={OPTIONS}
          everyone={false}
          onChange={vi.fn()}
          disabled={disabled}
        />
      </FrappUi>
    );
    const cabinet = () =>
      tree!.root
        .findAllByType(Chip)
        .find((chip) => chip.props.label === "Cabinet")!.props;
    await act(async () => {
      tree = create(at(false));
    });
    expect(cabinet().onRemove).toBeDefined();
    await act(async () => tree!.update(at(true)));
    expect(cabinet().onRemove).toBeUndefined();
    expect(cabinet().fixed).toBe(true);
  });

  it("hides people when allowPeople is false (categories)", async () => {
    const onChange = vi.fn();
    await act(async () => {
      tree = create(
        <FrappUi>
          <RolePills
            question="see"
            pills={[]}
            options={OPTIONS}
            everyone
            allowPeople={false}
            onChange={onChange}
          />
        </FrappUi>,
      );
    });
    await act(async () =>
      pressable(CHANNEL_EDIT_WORDS.addTo("see")).props.onPress(),
    );
    expect(pressable("Cabinet")).toBeTruthy();
    expect(labelled("Bob Diaz")).toHaveLength(0);
  });

  it("draws a person pill with a face and shows no X or + for a read-only member", async () => {
    const pills: ChannelAccessPill[] = [
      {
        entry: "user:u1",
        kind: "user",
        userId: "u1",
        name: "Alex Chen",
        color: null,
      },
    ];
    await act(async () => {
      tree = create(
        <FrappUi>
          <RolePills
            question="see"
            pills={pills}
            options={OPTIONS}
            everyone={false}
          />
        </FrappUi>,
      );
    });
    expect(screenText(tree!)).toContain("Alex Chen");
    const faces = tree!.root.findAllByType(Face);
    expect(faces).toHaveLength(1);
    expect(faces[0]?.props.name).toBe("Alex Chen");
    expect(faces[0]?.props.size).toBe("tiny");
    expect(labelled(CHANNEL_EDIT_WORDS.remove("Alex Chen"))).toHaveLength(0);
    expect(labelled(CHANNEL_EDIT_WORDS.addTo("see"))).toHaveLength(0);
  });

  it("opens the channel back to everyone via the first row", async () => {
    const onChange = vi.fn();
    const pills: ChannelAccessPill[] = [
      { entry: "role:r1", kind: "role", name: "Cabinet", color: "#5B8DEF" },
    ];
    await act(async () => {
      tree = create(
        <FrappUi>
          <RolePills
            question="see"
            pills={pills}
            options={OPTIONS}
            everyone={false}
            onChange={onChange}
          />
        </FrappUi>,
      );
    });
    await act(async () =>
      pressable(CHANNEL_EDIT_WORDS.addTo("see")).props.onPress(),
    );
    await act(async () =>
      pressable(CHANNEL_ACCESS_EVERYONE.see).props.onPress(),
    );
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("ignores ticks and Open to everyone while disabled (save in flight)", async () => {
    const onChange = vi.fn();
    const pills: ChannelAccessPill[] = [
      { entry: "role:r1", kind: "role", name: "Cabinet", color: "#5B8DEF" },
    ];
    await act(async () => {
      tree = create(
        <FrappUi>
          <RolePills
            question="see"
            pills={pills}
            options={OPTIONS}
            everyone={false}
            onChange={onChange}
          />
        </FrappUi>,
      );
    });
    await act(async () =>
      pressable(CHANNEL_EDIT_WORDS.addTo("see")).props.onPress(),
    );
    await act(async () => {
      tree!.update(
        <FrappUi>
          <RolePills
            question="see"
            pills={pills}
            options={OPTIONS}
            everyone={false}
            onChange={onChange}
            disabled
          />
        </FrappUi>,
      );
    });
    await act(async () => pressable("Bob Diaz").props.onPress());
    await act(async () =>
      pressable(CHANNEL_ACCESS_EVERYONE.see).props.onPress(),
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it("renders the reach summary and collapses lists over 12 entries to 10 plus 'and N more'", async () => {
    const pills: ChannelAccessPill[] = Array.from({ length: 14 }, (_, i) => ({
      entry: `user:u${i + 1}`,
      kind: "user",
      userId: `u${i + 1}`,
      name: `Member ${i + 1}`,
      color: null,
    }));
    await act(async () => {
      tree = create(
        <FrappUi>
          <RolePills
            question="see"
            pills={pills}
            options={OPTIONS}
            everyone={false}
            summary="14 people · nobody else sees it. The President always can."
          />
        </FrappUi>,
      );
    });
    const before = screenText(tree!);
    expect(before).toContain("Member 10");
    expect(before).not.toContain("Member 11");
    expect(before).toContain("and 4 more");
    expect(before).toContain(
      "14 people · nobody else sees it. The President always can.",
    );
    await act(async () => pressable("and 4 more").props.onPress());
    const after = screenText(tree!);
    expect(after).toContain("Member 14");
    expect(after).not.toContain("and 4 more");
  });
});
