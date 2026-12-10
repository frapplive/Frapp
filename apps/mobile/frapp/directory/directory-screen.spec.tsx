import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DirectoryRow } from "@repo/hooks";

/**
 * The Directory on the phone (#6454, 3D2 to 3D4; R8Phones, R15Directory),
 * web's `directory-page.spec.tsx` as a screen: the lists and who sees
 * Invited, the rows and their line, the sort pill, the filter sheet's rows
 * and count, the office list, a search that finds nobody, and the give-a-role
 * mode's answers. What the list holds is `useDirectory`'s, which has its own
 * spec; here it is a stand-in the test shapes.
 */
const state = vi.hoisted(() => ({
  dir: {} as Record<string, unknown>,
  give: vi.fn(),
  showRole: vi.fn(),
}));

// The role picker's options are a FlatList's rows.
vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  useChapterModules: () => ({
    status: "ready",
    isEnabled: () => true,
    retry: vi.fn(),
  }),
}));
vi.mock("@/frapp/directory/invite-sheet", () => ({
  InviteSheet: (props: { open: boolean }) =>
    props.open ? "invite stand-in" : null,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  // The list shown is the one asked for, as the hook answers someone who
  // may see it.
  useDirectory: (input: { list: string }) => ({
    list: input.list,
    ...state.dir,
  }),
  useGiveRole: () => ({ mutate: state.give, isPending: false }),
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
  useEmailInvites: () => ({ mutate: vi.fn(), isPending: false }),
  useRevokeInvite: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { useRouter } from "expo-router";
import { DIRECTORY_WORDS as WORDS } from "@repo/hooks";
import { DirectoryScreen } from "@/frapp/directory/directory-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

function row(
  userId: string,
  name: string,
  extra: Partial<DirectoryRow> = {},
): DirectoryRow {
  return {
    member: { id: `m-${userId}`, user_id: userId } as DirectoryRow["member"],
    name,
    line: null,
    lineReady: true,
    pending: false,
    rank: null,
    tied: 0,
    figure: null,
    own: false,
    ...extra,
  };
}

function directory(overrides: Record<string, unknown> = {}) {
  const rows = [
    row("u1", "Aaron Blake", { line: "Spring 2025" }),
    row("u2", "Andre Whitfield", { pending: true, line: "New Member" }),
    row("u3", "Ben Castillo", { lineReady: false, line: "President" }),
  ];
  return {
    status: "ready",
    error: null,
    retry: vi.fn(),
    read: { data: [] },
    chapterName: "Northfield",
    classWord: "Pledge class",
    viewerId: "me",
    counts: { actives: 47, alumni: 212, invited: 3 },
    can: { invite: false, giveRole: false, seesPhoneReach: false },
    modules: { points: true, service: true },
    roles: [{ id: "r1", name: "Secretary" }],
    givableRoles: [{ id: "r1", name: "Secretary" }],
    sort: "name:asc",
    sortOptions: [
      { value: "name:asc", label: "Name", says: "Sorted by name" },
      { value: "office", label: "Office", says: "Sorted by office" },
    ],
    standing: null,
    filters: [
      {
        key: "status",
        label: "Status",
        options: [
          { value: "any", label: "Any status" },
          { value: "pending", label: "Pending" },
        ],
        value: "any",
        anyValue: "any",
        onChange: vi.fn(),
      },
    ],
    filterCount: 0,
    clearFilters: vi.fn(),
    showRole: state.showRole,
    shown: rows.length,
    total: rows.length,
    rows,
    offices: [],
    classSections: [],
    search: {
      query: "",
      setQuery: vi.fn(),
      on: false,
      words: [],
      loading: false,
      isError: false,
      retry: vi.fn(),
      actives: [],
      alumni: [],
    },
    invited: { status: "ready", waiting: [], recent: [] },
    ...overrides,
  };
}

let tree: ReactTestRenderer | undefined;
const draw = async () => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <DirectoryScreen />
      </FrappUi>,
    );
  });
};
const text = () => screenText(tree!);
/** A control or a row, by what a screen reader hears. */
const pressable = (label: string | RegExp) =>
  tree!.root.find(
    (node) =>
      typeof node.props.onPress === "function" &&
      typeof node.props.accessibilityLabel === "string" &&
      (typeof label === "string"
        ? node.props.accessibilityLabel === label
        : label.test(node.props.accessibilityLabel)),
  );
const press = async (label: string | RegExp) => {
  // A "..." opens its menu where it was pressed.
  await act(async () =>
    pressable(label).props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  state.dir = directory();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("the Directory on the phone", () => {
  it("shows Actives and Alumni with their counts, and Invited only to someone who can invite", async () => {
    await draw();
    expect(text()).toContain(WORDS.actives);
    expect(text()).toContain(WORDS.alumni);
    expect(text()).not.toContain(WORDS.invited);
    act(() => tree!.unmount());
    state.dir = directory({
      can: { invite: true, giveRole: false, seesPhoneReach: false },
    });
    await draw();
    expect(text()).toContain(WORDS.invited);
  });

  it("opens on Invited when asked to, as Members and invites' Invited row asks", async () => {
    state.dir = directory({
      can: { invite: true, giveRole: false, seesPhoneReach: false },
    });
    await act(async () => {
      tree = create(
        <FrappUi>
          <DirectoryScreen opensOn="invited" />
        </FrappUi>,
      );
    });
    // Invited's list, not Actives' rows.
    expect(text()).not.toContain("Aaron Blake");
  });

  it("draws a row as a face, a name and one line, and waits for the roles before an office", async () => {
    await draw();
    expect(text()).toContain("Aaron Blake");
    expect(text()).toContain("Spring 2025");
    // Ben's line names an office, which waits for the roles and tiers.
    expect(text()).toContain("Ben Castillo");
    expect(text()).not.toContain("President");
  });

  it("opens a member's page from their row", async () => {
    await draw();
    await press(/^Aaron Blake/);
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      "/x/member?member=u1",
    );
  });

  it("says the sort on its pill, and lists the filters with how many are shown", async () => {
    await draw();
    expect(text()).toContain("Sorted by name");
    await press(/^Filter/);
    expect(text()).toContain(WORDS.sortBy);
    expect(text()).toContain("Status");
    expect(text()).toContain(WORDS.shownOf(3, 3));
  });

  it("shows a filter that is on as a chip, with how many are left", async () => {
    state.dir = directory({
      filters: [
        {
          key: "status",
          label: "Status",
          options: [
            { value: "any", label: "Any status" },
            { value: "pending", label: "Pending" },
          ],
          value: "pending",
          anyValue: "any",
          onChange: vi.fn(),
        },
      ],
      filterCount: 1,
      shown: 1,
      total: 3,
    });
    await draw();
    expect(text()).toContain("Pending");
    expect(text()).toContain(WORDS.shownOf(1, 3));
  });

  it("opens one holder of an office, and narrows to several", async () => {
    state.dir = directory({
      sort: "office",
      offices: [
        {
          key: "t1",
          title: "Cabinet",
          cut: false,
          rows: [
            {
              role: { id: "pres", name: "President" },
              holders: [row("u9", "Elias Brandt")],
            },
            {
              role: { id: "rec", name: "Recruitment Committee" },
              holders: [row("u1", "Aaron Blake"), row("u2", "Cole Hartman")],
            },
            { role: { id: "tres", name: "Treasurer" }, holders: [] },
          ],
        },
      ],
    });
    await draw();
    expect(text()).toContain(WORDS.people(2));
    expect(text()).toContain(WORDS.nobodyYet);
    await press(/^President/);
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      "/x/member?member=u9",
    );
    await press(/^Recruitment Committee/);
    expect(state.showRole).toHaveBeenCalledWith("rec");
  });

  it("says what a search that found nobody looked through, and offers Invite someone to an inviter", async () => {
    state.dir = directory({
      can: { invite: true, giveRole: false, seesPhoneReach: false },
      search: {
        ...directory().search,
        query: "zach",
        on: true,
        words: ["zach"],
      },
    });
    await draw();
    expect(text()).toContain(WORDS.nobodyNamed("zach"));
    expect(text()).toContain(WORDS.lookedThrough(47, 212));
    expect(text()).toContain(WORDS.inviteSomeone);
  });

  it("lists a search in two sections, Actives then Alumni", async () => {
    state.dir = directory({
      search: {
        ...directory().search,
        query: "co",
        on: true,
        words: ["co"],
        actives: [row("u4", "Cole Hartman")],
        alumni: [row("u5", "Colin Baird", { line: "Class of 2024 · Denver" })],
      },
    });
    await draw();
    const shown = text();
    expect(shown.indexOf(WORDS.actives)).toBeLessThan(shown.indexOf("Hartman"));
    expect(shown.indexOf("Hartman")).toBeLessThan(shown.indexOf("Baird"));
    expect(shown).toContain("Class of 2024 · Denver");
  });
});

describe("giving a role to several on the phone", () => {
  beforeEach(() => {
    state.dir = directory({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
    });
  });

  it("chooses members, gives the role, and says what happened to each", async () => {
    await draw();
    await press(/^More for/);
    await press(WORDS.giveRoleToSeveral);
    await press(WORDS.choose("Aaron Blake"));
    await press(WORDS.choose("Andre Whitfield"));
    expect(text()).toContain(WORDS.chosen(2));
    await press(WORDS.giveRole);
    await press("Secretary");
    expect(state.give).toHaveBeenCalledWith(
      { role_id: "r1", member_ids: ["m-u1", "m-u2"] },
      expect.anything(),
    );
    const done = state.give.mock.calls[0]![1] as {
      onSuccess: (answers: unknown[]) => void;
    };
    await act(async () =>
      done.onSuccess([
        { member_id: "m-u1", outcome: "given", message: null },
        { member_id: "m-u2", outcome: "failed", message: "broke" },
      ]),
    );
    expect(text()).toContain(WORDS.given);
    expect(text()).toContain(WORDS.failed);

    // Only the ones that broke are asked again.
    await press(WORDS.retryFailed);
    expect(state.give).toHaveBeenLastCalledWith(
      { role_id: "r1", member_ids: ["m-u2"] },
      expect.anything(),
    );
  });

  it("shows a refusal's reason, and already held", async () => {
    await draw();
    await press(/^More for/);
    await press(WORDS.giveRoleToSeveral);
    await press(WORDS.choose("Aaron Blake"));
    await press(WORDS.choose("Ben Castillo"));
    await press(WORDS.giveRole);
    await press("Secretary");
    const done = state.give.mock.calls[0]![1] as {
      onSuccess: (answers: unknown[]) => void;
    };
    await act(async () =>
      done.onSuccess([
        { member_id: "m-u1", outcome: "already_held", message: null },
        {
          member_id: "m-u3",
          outcome: "refused",
          message: "They rank above you",
        },
      ]),
    );
    expect(text()).toContain(WORDS.alreadyHeld);
    expect(text()).toContain(`${WORDS.refused}: They rank above you`);
    expect(text()).not.toContain(WORDS.retryFailed);
  });

  it("leaves by the way back, which clears the choice", async () => {
    await draw();
    await press(/^More for/);
    await press(WORDS.giveRoleToSeveral);
    await press(WORDS.choose("Aaron Blake"));
    await press(/^Back/);
    expect(text()).not.toContain(WORDS.chosen(1));
    expect(text()).toContain(WORDS.title);
    // Back in, nobody is chosen.
    await press(/^More for/);
    await press(WORDS.giveRoleToSeveral);
    expect(text()).toContain(WORDS.chosen(0));
  });
});
