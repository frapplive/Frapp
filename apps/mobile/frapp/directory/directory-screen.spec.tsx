import { viewWord } from "@/test/view-word";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONTROL_WORDS, EMPTY_PLACES } from "@repo/validation";
import { rangeFilterRow } from "@repo/hooks/filter-rows";
import {
  directoryFixture,
  directoryRowFixture,
  directoryRowsFixture,
} from "@repo/hooks/directory-fixtures";
import {
  DIRECTORY_SCALE,
  scaleRows,
} from "@repo/hooks/directory-scale-fixtures";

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
  /** What the screen last asked the list for. */
  asked: null as {
    list: string;
    sort: string | null;
    whole?: boolean;
  } | null,
  myLink: null as { token: string } | null,
  give: vi.fn(),
  showRole: vi.fn(),
  classes: [] as { id: string; name: string }[],
  moveClass: vi.fn(),
  createClass: vi.fn(),
  dm: vi.fn(),
  block: vi.fn<
    (id: string, on?: { onSuccess?: () => void }) => Promise<unknown>
  >(() => Promise.resolve()),
  updateRoles: vi.fn(),
  blockIds: new Set<string>(),
}));
const toast = vi.hoisted(() => vi.fn());

// The role picker's options are a FlatList's rows.
vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return { ...reactNativeStub, FlatList: RenderingFlatList };
});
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
// Who asked to join a council, whose own spec has it.
vi.mock("@/frapp/directory/asked-to-join", async () => {
  const { Text } = await import("react-native");
  return { AskedToJoin: () => <Text>Asked stand-in</Text> };
});
vi.mock("@repo/ui/phone/toast", async () => ({
  ...(await vi.importActual<typeof import("@repo/ui/phone/toast")>(
    "@repo/ui/phone/toast",
  )),
  toast,
  errorToast: (said: object) => toast({ ...said, tone: "error" }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  // The list shown is the one asked for, as the hook answers someone who
  // may see it.
  useDirectory: (input: { list: string; sort: string | null }) => {
    state.asked = input;
    return { list: input.list, ...state.dir };
  },
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
  useMyChapterLinkShare: () => ({ data: state.myLink }),
  usePledgeClasses: () => ({ data: state.classes }),
  usePledgeClassOrder: () => ({
    read: { data: state.classes },
    classes: state.classes,
    saving: false,
    move: state.moveClass,
  }),
  useCreatePledgeClass: () => ({
    mutateAsync: state.createClass,
    isPending: false,
  }),
  useRenamePledgeClass: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeletePledgeClass: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  // Give role's sheet calls `mutate`; the Roles list's tick, `mutateAsync`.
  useGiveRole: () => ({
    mutate: state.give,
    mutateAsync: state.give,
    isPending: false,
  }),
  useUpdateMemberRoles: () => ({
    mutateAsync: state.updateRoles,
    isPending: false,
  }),
}));
// A row's long press (#7898 row 7): Message, Roles, Block.
vi.mock("@repo/hooks/use-chat-safety", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-safety")>()),
  useBlockMember: () => ({ mutateAsync: state.block, isPending: false }),
  useUnblockMember: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useBlockedUserIds: () => ({
    status: "ready",
    ids: state.blockIds,
    isPaused: false,
    isRetrying: false,
    retry: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useGetOrCreateDm: () => ({ mutate: state.dm, isPending: false }),
}));
vi.mock("@repo/hooks/use-invites", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-invites")>()),
  useEmailInvites: () => ({ mutate: vi.fn(), isPending: false }),
  useRevokeInvite: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { useLocalSearchParams, useRouter } from "expo-router";
import { NavigationContext } from "expo-router/react-navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DIRECTORY_WORDS as WORDS, FrappClientProvider } from "@repo/hooks";
import { directoryRowFacts } from "@repo/hooks/directory-views";
import { DirectoryScreen } from "@/frapp/directory/directory-screen";
import { tellOpenedAgain } from "@/frapp/ui/opened-again";
import { FrappUi } from "@/frapp/ui/provider";
import { androidBack } from "@/test/android-back";
import { keptList } from "@/test/kept-list";
import { screenText, treeJson } from "@/test/screen-text";

const row = directoryRowFixture;

function directory(overrides: Record<string, unknown> = {}) {
  return directoryFixture(
    {
      fn: vi.fn,
      rows: directoryRowsFixture([{}, {}, { line: "President" }]),
      showRole: state.showRole,
    },
    {
      viewerId: "me",
      roles: [{ id: "r1", name: "Secretary" }],
      givableRoles: [{ id: "r1", name: "Secretary" }],
      givableRolesFor: () => [{ id: "r1", name: "Secretary" }],
      rowFor: () => null,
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
      ...overrides,
    },
  );
}

let tree: ReactTestRenderer | undefined;
const draw = async (screen: React.ReactElement = <DirectoryScreen />) => {
  await act(async () => {
    tree = create(
      <QueryClientProvider client={new QueryClient()}>
        <FrappClientProvider client={{} as never}>
          <FrappUi>{screen}</FrappUi>
        </FrappClientProvider>
      </QueryClientProvider>,
    );
  });
};
const text = () => screenText(tree!);
const menuRows = () =>
  tree!.root
    .findAll((node) => node.props.accessibilityRole === "menuitem")
    .filter((node) => typeof node.props.onPress === "function")
    .map((node) => node.props.accessibilityLabel as string);
/** The rows of the lists' dropdown, once it is open (#8315). */
const listRows = () => [
  ...new Set(
    tree!.root
      .findAll(
        (node) =>
          node.props.accessibilityRole === "radio" &&
          typeof node.props.onPress === "function",
      )
      .map((node) => node.props.accessibilityLabel as string),
  ),
];
const openLists = () => press(new RegExp(`^${WORDS.lists}, `));
/** Opens the lists' dropdown and picks the list whose row starts so. */
/** The filters are the last row of the lists' own list (#9141). */
const openFilter = async () => {
  await openLists();
  await press(/^Filter/);
};
const chooseList = async (name: string) => {
  await openLists();
  const row = tree!.root.findAll(
    (node) =>
      node.props.accessibilityRole === "radio" &&
      typeof node.props.onPress === "function" &&
      (node.props.accessibilityLabel as string).startsWith(name),
  )[0]!;
  await act(async () => row.props.onPress());
};
const labels = () =>
  tree!.root
    .findAll(
      (node) =>
        typeof node.props.onPress === "function" &&
        typeof node.props.accessibilityLabel === "string",
    )
    .map((node) => node.props.accessibilityLabel as string);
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

let phone: ReturnType<typeof androidBack>;

beforeEach(() => {
  vi.clearAllMocks();
  phone = androidBack();
  state.dir = directory();
  state.classes = [];
  state.myLink = null;
  state.blockIds = new Set();
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("the Directory on the phone", () => {
  it("keeps where each of its lists was scrolled (#8669)", async () => {
    await draw();
    expect(keptList(tree!)).toBe("directory:actives");
    state.dir = directory({ list: "alumni" });
    await draw();
    expect(keptList(tree!)).toBe("directory:alumni");
  });

  it("has who asked to join a council over its members, which are named under them", async () => {
    const under = async (asked: number | null) => {
      act(() => tree?.unmount());
      state.dir = directory({ asked });
      await draw();
      const [, after] = text().split("Asked stand-in\n");
      return after?.split("\n") ?? null;
    };
    expect(await under(1)).toContain("Members");
    // Nobody asks now: the members are the only list, and need no name.
    expect(await under(0)).not.toContain("Members");
    // Someone who can't answer.
    expect(await under(null)).toBeNull();
  });

  it("goes back to who asked to join when their notice is tapped again (#9332)", async () => {
    await draw(<DirectoryScreen opensOn="actives" />);
    await chooseList("Alumni");
    expect(state.asked?.list).toBe("alumni");
    await act(async () => tellOpenedAgain());
    expect(state.asked?.list).toBe("actives");
    const { search, clearFilters } = state.dir as {
      search: { setQuery: unknown };
      clearFilters: unknown;
    };
    expect(search.setQuery).toHaveBeenCalledWith("");
    expect(clearFilters).toHaveBeenCalled();
  });

  it("lets a member who can't invite copy their own link (#6560), its own button when it's all there is", async () => {
    state.myLink = { token: "tok-mine" };
    await draw();
    // A "..." of one is that one's button (#7898 row 13).
    expect(labels().some((label) => label.startsWith("More for"))).toBe(false);
    await press(WORDS.copyLink);
    const { setStringAsync } = await import("expo-clipboard");
    expect(setStringAsync).toHaveBeenCalledWith(
      expect.stringMatching(/\/join\?token=tok-mine$/),
    );
    // It stays on screen, so it answers itself (#8554).
    expect(labels()).toContain("Copied");
  });

  it("copies the emails of everyone shown on Alumni, for the exec board only (#8922)", async () => {
    const exec = {
      list: "alumni",
      can: { invite: false, giveRole: false, copyEmails: true },
      emails: {
        text: "ana@example.com, ben@example.com",
        count: 2,
        hidden: 1,
        missing: 0,
        coming: false,
      },
    };
    state.dir = directory(exec);
    await draw();
    await press("Copy emails");
    const { setStringAsync } = await import("expo-clipboard");
    expect(setStringAsync).toHaveBeenCalledWith(
      "ana@example.com, ben@example.com",
    );
    expect(labels()).toContain("Copied");
    act(() => tree!.unmount());
    state.dir = directory({ ...exec, can: { invite: false, giveRole: false } });
    await draw();
    expect(labels()).not.toContain("Copy emails");
  });

  it("picks a range of years from its two rows in the Filter sheet, shown as one chip (#8922)", async () => {
    const picked = vi.fn();
    state.dir = directory({
      list: "alumni",
      filterCount: 1,
      filters: [
        rangeFilterRow({
          key: "year",
          label: "Class year",
          anyLabel: "Any year",
          options: ["2018", "2020", "2022"].map((year) => ({
            value: year,
            label: year,
          })),
          value: { from: "2018", to: null },
          chip: (says) => `Class of ${says}`,
          onChange: picked,
        }),
      ],
    });
    await draw();
    expect(text()).toContain("Class of 2018 and later");
    await openFilter();
    await press("Class year, to, Any year");
    expect(text()).toContain("Class year, to");
    await press("2022");
    expect(picked).toHaveBeenCalledWith({ to: "2022" });
  });

  it("leads with the officers over the chapter's own word for the rest, each a press away", async () => {
    const open = vi.mocked(useRouter)().push;
    const [eli, sam] = [
      directoryRowFixture("u1", "Eli Foster", {
        columns: { office: "Treasurer", className: null, year: 2027 },
        missingBase: true,
      }),
      directoryRowFixture("u2", "Sam Abernathy"),
    ];
    state.dir = directory({
      rows: [eli, sam],
      led: { title: "Brothers", officers: [eli], members: [sam] },
    });
    await draw();
    expect(text()).toContain("Officers");
    expect(text()).toContain("Brothers");
    // Their first name and office, with the mark their row would have, said.
    expect(text()).toContain("Treasurer");
    expect(text()).not.toContain("Eli Foster");
    await press(`Eli Foster, Treasurer, ${WORDS.needsBaseRole}`);
    expect(open).toHaveBeenCalledWith("/member?member=u1");
  });

  it("opens on Members, offers Alumni under the page's name, and Invited only to someone who can invite (#8315)", async () => {
    await draw();
    expect(text()).toContain(WORDS.members);
    await openLists();
    const has = (name: string) =>
      listRows().some((label) => label.startsWith(name));
    expect(has(WORDS.alumni)).toBe(true);
    expect(has(WORDS.invited)).toBe(false);
    act(() => tree!.unmount());
    state.dir = directory({
      can: { invite: true, giveRole: false, seesPhoneReach: false },
    });
    await draw();
    await openLists();
    expect(has(WORDS.invited)).toBe(true);
  });

  it("opens on Invited when asked to, as Members and invites' Invited row asks", async () => {
    state.dir = directory({
      can: { invite: true, giveRole: false, seesPhoneReach: false },
    });
    await draw(<DirectoryScreen opensOn="invited" />);
    // Invited's list, not Actives' rows.
    expect(text()).not.toContain("Aaron Blake");
  });

  it("comes back to the list and the sort it was left on; a link's list wins (#8644)", async () => {
    const reopen = async (screen?: React.ReactElement) => {
      act(() => tree!.unmount());
      await draw(screen);
    };
    await draw();
    await chooseList(WORDS.alumni);
    expect(state.asked).toMatchObject({ list: "alumni", sort: null });
    // Sort is the Filter sheet's first row (#8315).
    await openFilter();
    await press(new RegExp(`^${WORDS.sortBy}`));
    await act(async () =>
      tree!.root
        .find((node) => typeof node.props.onPick === "function")
        .props.onPick("office"),
    );
    await reopen();
    expect(state.asked).toMatchObject({
      list: "alumni",
      sort: "office",
      whole: false,
    });
    // Settings' "Order and classes" is the Actives' order, whatever was open.
    vi.mocked(useLocalSearchParams).mockReturnValue({ sort: "order:asc" });
    await reopen();
    vi.mocked(useLocalSearchParams).mockReturnValue({});
    // Whole: no search or filter left from before stands over it.
    expect(state.asked).toMatchObject({
      list: "actives",
      sort: "order:asc",
      whole: true,
    });
    await reopen(<DirectoryScreen opensOn="invited" />);
    expect(state.asked).toMatchObject({ list: "invited", sort: null });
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
      "/member?member=u1",
    );
  });

  it("opens your own row on your Profile tab, as web does (#7546)", async () => {
    state.dir = directory({ viewerId: "u1" });
    await draw();
    await press(/^Aaron Blake/);
    expect(vi.mocked(useRouter)().dismissTo).toHaveBeenCalledWith("/profile");
    expect(vi.mocked(useRouter)().push).not.toHaveBeenCalled();
  });

  it("keeps the sort in the Filter sheet, with the filters and how many are shown (#8315)", async () => {
    await draw();
    // Nothing on the page says the plain order.
    expect(text()).not.toContain("Sorted by name");
    await openFilter();
    expect(text()).toContain(WORDS.sortBy);
    expect(text()).toContain("Status");
    expect(text()).toContain(WORDS.shownOf(3, 3));
  });

  it("says a sort other than A to Z in a chip whose X puts A to Z back (#8315)", async () => {
    state.dir = directory({
      sort: "year",
      sortOptions: [
        { value: "name:asc", label: "Name", says: "Sorted by name" },
        {
          value: "year",
          label: "Graduation year",
          says: "Sorted by graduation year",
        },
        {
          value: "points:desc",
          label: "Most points",
          says: "Sorted by most points",
        },
      ],
    });
    await draw();
    expect(text()).toContain("Sorted by graduation year");
    // Picked in the Filter sheet, then taken off by the chip's X.
    await openFilter();
    await press(new RegExp(`^${WORDS.sortBy}`));
    await press(/^Most points/);
    expect(state.asked?.sort).toBe("points:desc");
    await press(WORDS.clearSort("Graduation year"));
    expect(state.asked?.sort).toBeNull();
  });

  it("says nobody is here for an empty list, naming no role (#8818)", async () => {
    state.dir = directory({ rows: [], shown: 0, total: 0 });
    await draw();
    expect(text()).toContain(EMPTY_PLACES.directory.line);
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
      "/member?member=u9",
    );
    await press(/^Recruitment Committee/);
    expect(state.showRole).toHaveBeenCalledWith("rec");
  });

  it("names who a search did not find, and offers Invite someone to an inviter", async () => {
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
    expect(text()).toContain(WORDS.inviteSomeone);
  });

  it("lists a search in two sections, Members then Alumni", async () => {
    state.dir = directory({
      search: {
        ...directory().search,
        query: "co",
        on: true,
        words: ["co"],
        actives: [row("u4", "Cole Hartman")],
        alumni: [
          row("u5", "Colin Baird", {
            member: { id: "m-u5", user_id: "u5", is_alumni: true } as never,
            line: "Class of 2024 · Denver",
          }),
        ],
      },
    });
    await draw();
    const shown = text();
    expect(shown.indexOf(WORDS.members)).toBeLessThan(shown.indexOf("Hartman"));
    expect(shown.indexOf("Hartman")).toBeLessThan(shown.indexOf("Baird"));
    expect(shown).toContain("Class of 2024 · Denver");
  });
});

// The phone's rows are two lines, what someone does and their year under
// their name (#9146); an officer sees a
// yellow mark, not words, on a member missing a base role; the lists' tabs
// carry no counts.
// Changed in #8315 by pdcarlson, 2026-12-19: the tabs
// became one dropdown, whose rows have the room to carry each list's count.
describe("the Directory's rows and lists on the phone (12-17)", () => {
  it("draws the office, else the class, and the year under the name", async () => {
    state.dir = directory({
      rows: [
        row("u1", "Eli Foster", {
          member: { id: "m-u1", user_id: "u1", is_alumni: false } as never,
          columns: { office: "Treasurer", className: "Fall 2023", year: 2027 },
        }),
        row("u2", "Sam Ortiz", {
          columns: { office: null, className: "Fall 2024", year: 2028 },
        }),
      ],
    });
    await draw();
    expect(text()).toContain("Treasurer · 2027");
    expect(text()).toContain("Fall 2024 · 2028");
  });

  it("marks a member missing a base role, without words in the line", async () => {
    state.dir = directory({
      rows: [row("u1", "Aaron Blake", { missingBase: true })],
    });
    await draw();
    expect(labels()).toContain(WORDS.needsBaseRole);
    expect(text()).not.toContain("No base role");
  });

  it("names the lists in the dropdown with their counts, Actives under the chapter's name", async () => {
    state.dir = directory({
      split: true,
      labels: { actives: "Brothers", newMembers: "New Members" },
      counts: { actives: 18, newMembers: 6, alumni: 3, all: 31, invited: 0 },
    });
    await draw();
    expect(labels()).toContain(`${WORDS.lists}, Brothers`);
    await openLists();
    expect(listRows()).toEqual([
      "Brothers. 18",
      "New Members. 6",
      `${WORDS.alumni}. 3`,
      `${WORDS.all}. 31. Brothers and new members`,
    ]);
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

  it("starts from everyone, not from what a search had found", async () => {
    const setQuery = vi.fn();
    const dir = state.dir as ReturnType<typeof directory>;
    state.dir = { ...dir, search: { ...dir.search, setQuery } };
    await draw();
    await press(WORDS.giveRoleToSeveral);
    expect(setQuery.mock.calls).toEqual([[""]]);
  });

  it("can still be narrowed by a filter, on the list it began on", async () => {
    await draw();
    await press(WORDS.giveRoleToSeveral);
    const word = viewWord(() => tree!);
    expect(word.shown()).toEqual([CONTROL_WORDS.filter]);
    await press(WORDS.choose("Aaron Blake"));
    await word.openFilter();
    expect(text()).toContain(WORDS.sortBy);
    expect(text()).toContain(WORDS.chosen(1));
  });

  it("shows a refusal's reason, and already held", async () => {
    await draw();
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

  it("leaves by Cancel, which clears the choice", async () => {
    await draw();
    await press(WORDS.giveRoleToSeveral);
    await press(WORDS.choose("Aaron Blake"));
    await press(CONTROL_WORDS.cancel);
    expect(text()).not.toContain(WORDS.chosen(1));
    expect(text()).toContain(WORDS.title);
    // Back in, nobody is chosen.
    await press(WORDS.giveRoleToSeveral);
    expect(text()).toContain(WORDS.chosen(0));
  });

  it("leaves the choosing, not the Directory, by the phone's own back", async () => {
    const setOptions = vi.fn();
    const navigation = {
      setOptions,
      isFocused: () => true,
      addListener: () => () => {},
      getState: () => undefined,
    };
    await draw(
      <NavigationContext value={navigation as never}>
        <DirectoryScreen />
      </NavigationContext>,
    );
    // Nothing to leave yet: the press and the swipe pop the page.
    expect(phone.press()).toBe(false);
    expect(setOptions).not.toHaveBeenCalled();
    await press(WORDS.giveRoleToSeveral);
    await press(WORDS.choose("Aaron Blake"));
    expect(setOptions).toHaveBeenLastCalledWith({ gestureEnabled: false });
    expect(phone.press()).toBe(true);
    expect(text()).toContain(WORDS.title);
    expect(text()).not.toContain(WORDS.chosen(1));
    expect(setOptions).toHaveBeenLastCalledWith({ gestureEnabled: true });
    expect(phone.press()).toBe(false);
  });
});

/**
 * The order view (#6529): Actives in fraternal order, grouped by class with
 * each row led by its place, and for a holder of `members:order` an Edit
 * order mode whose grips drag a member to a place or into another class.
 */
describe("the Directory's fraternal order on the phone", () => {
  const ordered = (
    order: Partial<{ can: boolean; draggable: boolean; drop: unknown }> = {},
  ) => {
    const r1 = row("u1", "Aaron Blake", { rank: 1, tied: 1 });
    const r2 = row("u2", "Andre Whitfield", { rank: 2, tied: 1 });
    const r3 = row("u3", "Ben Castillo", { rank: 3, tied: 1 });
    state.classes = [
      { id: "c1", name: "Spring 2025" },
      { id: "c2", name: "Fall 2025" },
    ];
    const can = order.can ?? true;
    return directory({
      sort: "order:asc",
      sortOptions: [
        { value: "name:asc", label: "Name", says: "Sorted by name" },
        {
          value: "order:asc",
          label: "Fraternal order",
          says: "Sorted by fraternal order",
        },
      ],
      can: {
        invite: false,
        giveRole: false,
        order: can,
        seesPhoneReach: false,
      },
      order: {
        can,
        draggable: order.draggable ?? can,
        saving: false,
        error: null,
        drop: order.drop ?? vi.fn(),
      },
      classSections: [
        { key: "c1", title: "Spring 2025", rows: [r1, r2] },
        { key: "c2", title: "Fall 2025", rows: [r3] },
      ],
    });
  };
  const grips = () =>
    tree!.root.findAll(
      (node) => node.props.name === "grip" && typeof node.type !== "string",
    );
  const addClass = () =>
    tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === "Add Pledge class" &&
        typeof node.props.onSubmitEditing === "function",
    );
  const sortable = () =>
    tree!.root.find(
      (node) =>
        typeof node.props.onMove === "function" &&
        typeof node.props.onStep === "function",
    );

  it("leads each row with its place, with no grips and no Edit order for a member who can't order", async () => {
    state.dir = ordered({ can: false });
    await draw();
    expect(text()).toContain("Spring 2025");
    expect(text()).toContain("Fall 2025");
    expect(text()).toContain("3");
    expect(text()).not.toContain("Edit order");
    expect(grips()).toHaveLength(0);
  });

  it("opens Edit order with a grip on each member and class, and Done closes it", async () => {
    state.dir = ordered();
    await draw();
    expect(grips()).toHaveLength(0);
    await press("Edit order");
    expect(grips()).toHaveLength(5);
    expect(addClass().length).toBeGreaterThan(0);
    await press("Done");
    expect(grips()).toHaveLength(0);
    expect(text()).toContain("Edit order");
  });

  it("closes Edit order by the phone's own back", async () => {
    state.dir = ordered();
    await draw();
    await press("Edit order");
    expect(phone.press()).toBe(true);
    expect(grips()).toHaveLength(0);
  });

  it("saves a drop into another class at once, and offers Undo", async () => {
    const undo = vi.fn().mockResolvedValue(undefined);
    const drop = vi.fn().mockResolvedValue(undo);
    state.dir = ordered({ drop });
    await draw();
    await press("Edit order");
    // Aaron (row 1, under Spring's heading) onto the end, under Fall 2025.
    await act(async () => sortable().props.onMove(1, 4));
    expect(drop).toHaveBeenCalledWith("u1", "c2", 1);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Moved Aaron Blake",
        action: expect.objectContaining({ label: "Undo" }),
      }),
    );
    const { action } = toast.mock.calls[0]![0] as {
      action: { onAction: () => void };
    };
    await act(async () => action.onAction());
    expect(undo).toHaveBeenCalled();
  });

  it("says someone else changed the order when the save is refused", async () => {
    const drop = vi.fn().mockRejectedValue({ statusCode: 409 });
    state.dir = ordered({ drop });
    await draw();
    await press("Edit order");
    await act(async () => sortable().props.onMove(2, 1));
    expect(drop).toHaveBeenCalledWith("u2", "c1", 0);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Someone changed this order. Reload and try again.",
      }),
    );
  });

  it("answers a screen reader's move, or that there was none", async () => {
    const drop = vi.fn().mockResolvedValue(vi.fn());
    state.dir = ordered({ drop });
    await draw();
    await press("Edit order");
    const step = async (at: number, to: "up" | "down") => {
      let said: unknown;
      await act(async () => void (said = sortable().props.onStep(at, to)));
      return said;
    };
    // The last row has nothing under it.
    expect(await step(4, "down")).toBe(false);
    expect(drop).not.toHaveBeenCalled();
    expect(await step(1, "down")).toBe("");
    expect(drop).toHaveBeenCalledWith("u1", "c1", 1);
    expect(await step(0, "up")).toBe(false);
    expect(await step(0, "down")).toBe("Spring 2025, 2 of 2");
  });

  it("is recorded by a name that isn't the chapter's own word for it", async () => {
    state.dir = ordered();
    await draw();
    await press("Edit order");
    expect(sortable().props).toMatchObject({
      label: "Fraternal order",
      track: "Directory order",
    });
  });

  it("moves a class by its heading's grip", async () => {
    state.dir = ordered();
    await draw();
    await press("Edit order");
    // Fall 2025's heading (row 3) to the top.
    await act(async () => sortable().props.onMove(3, 0));
    expect(state.moveClass).toHaveBeenCalledWith(1, 0);
  });

  it("keeps the class tools from someone without members:order", async () => {
    state.dir = ordered({ can: false, draggable: true });
    await draw();
    await press("Edit order");
    expect(addClass()).toHaveLength(0);
    expect(
      tree!.root.findAll(
        (node) =>
          typeof node.props.accessibilityLabel === "string" &&
          node.props.accessibilityLabel.startsWith("More for Spring"),
      ),
    ).toHaveLength(0);
  });

  // 3D7's scale check (#7439), as web's: every row drawn, each name and
  // line on one line, cut short rather than wrapped.
  it.each([
    ["actives", DIRECTORY_SCALE.actives],
    ["alumni", DIRECTORY_SCALE.alumni],
  ] as const)(
    "draws all of a %s list of %i, each name and line on one line",
    async (list, count) => {
      const rows = scaleRows(list);
      state.dir = directory({
        list,
        rows,
        shown: rows.length,
        total: rows.length,
      });
      await draw();
      for (const each of [rows[0]!, rows.at(-1)!]) {
        const name = tree!.root.find(
          (node) =>
            (node.type as unknown) === "Text" &&
            node.props.children === each.name,
        );
        expect(name.props.numberOfLines).toBe(1);
        const lines = tree!.root.findAll(
          (node) =>
            (node.type as unknown) === "Text" &&
            node.props.children === directoryRowFacts(each),
        );
        expect(lines.length).toBeGreaterThan(0);
        for (const line of lines) expect(line.props.numberOfLines).toBe(1);
      }
      const names = tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "Text" &&
          rows.some((each) => each.name === node.props.children),
      );
      expect(new Set(names.map((node) => node.props.children)).size).toBe(
        count,
      );
    },
  );
});

describe("the Directory's header, by web's rule (#7898 row 13)", () => {
  it("gives an inviter Invite as the button on Actives, with no ... for nothing", async () => {
    state.dir = directory({
      can: { invite: true, giveRole: false, seesPhoneReach: false },
    });
    await draw();
    expect(labels()).toContain(WORDS.invite);
    expect(labels().some((label) => label.startsWith("More for"))).toBe(false);
  });

  it("puts Invite in ... off Actives, after Give a role to several", async () => {
    state.dir = directory({
      can: { invite: true, giveRole: true, seesPhoneReach: false },
    });
    await draw();
    await chooseList(WORDS.alumni);
    expect(labels()).not.toContain(WORDS.invite);
    await press(/^More for/);
    const rows = menuRows();
    expect(rows).toEqual([WORDS.giveRoleToSeveral, WORDS.invite]);
  });

  it("opens Invite once when New's Invite opens the Directory (#8191)", async () => {
    const { router } = await import("expo-router");
    state.dir = directory({
      can: { invite: true, giveRole: false, seesPhoneReach: false },
    });
    await draw(<DirectoryScreen inviteOnArrival />);
    expect(treeJson(tree!)).toContain("invite stand-in");
    // The one-shot mark is taken off, so coming back doesn't open it again.
    expect(router.setParams).toHaveBeenCalledWith({ new: undefined });
  });

  it("opens no Invite for someone who can't invite, whatever the address asks", async () => {
    await draw(<DirectoryScreen inviteOnArrival />);
    expect(treeJson(tree!)).not.toContain("invite stand-in");
  });

  it("draws a lone Invite off Actives as its own button", async () => {
    state.dir = directory({
      can: { invite: true, giveRole: false, seesPhoneReach: false },
    });
    await draw();
    await chooseList(WORDS.alumni);
    expect(labels()).toContain(WORDS.invite);
    expect(labels().some((label) => label.startsWith("More for"))).toBe(false);
  });
});

describe("a Directory row's long press (#7898 row 7)", () => {
  const holdRow = async (name: string) => {
    const row = tree!.root.find(
      (node) =>
        typeof node.props.onLongPress === "function" &&
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith(name),
    );
    await act(async () =>
      row.props.onLongPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };

  it("offers a member Message, then Block after a line", async () => {
    await draw();
    await holdRow("Aaron Blake");
    expect(menuRows()).toEqual([WORDS.message, "Block Aaron Blake"]);
    await press(WORDS.message);
    expect(state.dm).toHaveBeenCalledWith(
      { member_id: "u1" },
      expect.anything(),
    );
    const done = state.dm.mock.calls[0]![1] as {
      onSuccess: (data: unknown) => void;
    };
    await act(async () => done.onSuccess({ id: "dm1" }));
    expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
      "/channel?channel=dm1",
    );
  });

  it("offers an officer Roles, the member page's list that gives and takes", async () => {
    state.dir = directory({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
    });
    state.give.mockResolvedValue([
      { member_id: "m-u1", outcome: "given", message: "Given" },
    ]);
    await draw();
    await holdRow("Aaron Blake");
    expect(menuRows()).toEqual([
      WORDS.message,
      WORDS.roles,
      "Block Aaron Blake",
    ]);
    await press(WORDS.roles);
    expect(text()).toContain("Aaron Blake");
    await press("Secretary");
    expect(state.give).toHaveBeenCalledWith({
      role_id: "r1",
      member_ids: ["m-u1"],
    });
    expect(state.updateRoles).not.toHaveBeenCalled();
  });

  it("offers Unblock for someone blocked, and asks before blocking", async () => {
    state.blockIds = new Set(["u3"]);
    await draw();
    await holdRow("Ben Castillo");
    expect(menuRows()).toEqual(["Unblock Ben Castillo"]);
    act(() => tree!.unmount());
    state.blockIds = new Set();
    await draw();
    await holdRow("Aaron Blake");
    await press("Block Aaron Blake");
    expect(text()).toContain("Block Aaron Blake?");
    expect(state.block).not.toHaveBeenCalled();
  });

  it("holds no menu on your own row", async () => {
    state.dir = directory({
      rows: directoryRowsFixture([
        { member: { id: "m-me", user_id: "me" } as never },
      ]),
    });
    await draw();
    const own = tree!.root.findAll(
      (node) =>
        typeof node.props.onLongPress === "function" &&
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith("Aaron Blake"),
    );
    expect(own).toHaveLength(0);
  });
});
