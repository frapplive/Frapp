import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A member's page on the phone (#9146): who they are on a name card, Message
 * in the bar, Call, Text and Email over the facts, a number and an email that
 * also copy, their roles three then "N more", Points that open the ledger for
 * an officer, an alumnus with no points, and a "..." that lists only what the
 * viewer may do, Remove last and asked first.
 */
const state = vi.hoisted(() => ({
  dir: {} as Record<string, unknown>,
  profile: undefined as Record<string, unknown> | undefined,
  remove: vi.fn(),
  dm: vi.fn(),
  blockIds: new Set<string>(),
  timeOut: vi.fn(),
  lift: vi.fn(),
  mute: vi.fn(),
  unmute: vi.fn(),
  block: vi.fn<
    (id: string, on?: { onSuccess?: () => void }) => Promise<unknown>
  >(() => Promise.resolve()),
  unblock: vi.fn(),
  toast: vi.fn(),
  permissions: [] as string[],
  /** The leaderboard read failed. */
  standingsFailed: false,
  memberPoints: undefined as unknown,
  updateRoles: vi.fn(),
  give: vi.fn(),
  get: vi.fn(),
  restore: vi.fn(),
  myRing: undefined as string | undefined,
  memberRing: undefined as string | undefined,
  setRing: vi.fn(),
  blockedExt: [] as { user_id: string }[],
  /** The read of them failed, and with what. */
  readError: undefined as unknown,
  refetch: vi.fn(() => Promise.resolve()),
  /** Each read of the blocked-from-extensions list, by whether it runs. */
  blockedRead: vi.fn(),
  tasksModule: true,
  presence: { status: null, line: null } as {
    status: string | null;
    line: string | null;
  },
}));

vi.mock("react-native", async () => {
  const { reactNativeStub, RenderingFlatList } =
    await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    FlatList: RenderingFlatList,
    Linking: { openURL: vi.fn(() => Promise.resolve()) },
  };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  useChapterModules: () => ({
    status: "ready",
    isEnabled: (key: string) => key !== "tasks" || state.tasksModule,
    retry: vi.fn(),
  }),
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useDirectory: () => state.dir,
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
  // The moderation forms' reads and writes (#7529), as chat's forms use them.
  useMemberByUserId: () => ({
    data: state.profile,
    isError: state.readError !== undefined,
    error: state.readError,
    isFetching: false,
    refetch: state.refetch,
  }),
  useTimeOutMember: () => ({ mutateAsync: state.timeOut, isPending: false }),
  useLiftChatTimeout: () => ({ mutateAsync: state.lift, isPending: false }),
  useMuteMember: () => ({ mutateAsync: state.mute, isPending: false }),
  useUnmuteMember: () => ({ mutateAsync: state.unmute, isPending: false }),
  useBlockMember: () => ({ mutateAsync: state.block, isPending: false }),
  useUnblockMember: () => ({ mutateAsync: state.unblock, isPending: false }),
}));
// Another member's points (3D7): who may read the ledger, and their lines.
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-points", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-points")>()),
  useMemberPoints: (
    _id: string,
    _window: string,
    options: { enabled: boolean },
  ) => ({
    data: options.enabled ? state.memberPoints : undefined,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
// The ask-first forms read these at their own paths (`@repo/hooks/ask-first`).
vi.mock("@repo/hooks/use-chat-timeout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-timeout")>()),
  useLiftChatTimeout: () => ({ mutateAsync: state.lift, isPending: false }),
  useUnmuteMember: () => ({ mutateAsync: state.unmute, isPending: false }),
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
// The page's Message reads these at their own paths (`useMemberMessage`).
vi.mock("@repo/hooks/use-chat-safety", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-safety")>()),
  useUnblockMember: () => ({ mutateAsync: state.unblock, isPending: false }),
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
  useChannels: () => ({ data: [{ id: "ch-gen", name: "general" }] }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberByUserId: () => ({
    data: state.profile,
    isError: state.readError !== undefined,
    error: state.readError,
    isFetching: false,
    refetch: state.refetch,
  }),
  useCorrectMemberProfile: () => ({ mutate: vi.fn(), isPending: false }),
  useGiveRole: () => ({ mutateAsync: state.give, isPending: false }),
  useRemoveMember: () => ({ mutate: state.remove, isPending: false }),
  useUpdateMemberRoles: () => ({
    mutateAsync: state.updateRoles,
    isPending: false,
  }),
}));
// Put on beta and Take off beta (#7336), run from "...".
vi.mock("@repo/hooks/use-release-ring", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-release-ring")>()),
  useMyReleaseRing: () => ({ data: state.myRing }),
  useMemberReleaseRing: (_id: string, options: { enabled: boolean }) => ({
    data: options.enabled ? state.memberRing : undefined,
  }),
  useSetMemberReleaseRing: () => ({ mutate: state.setRing, isPending: false }),
}));
// Restore extension requests (#7898 row 5), run from "...".
vi.mock("@repo/hooks/use-task-extensions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-extensions")>()),
  useBlockedFromExtensions: ({ enabled }: { enabled: boolean }) => {
    state.blockedRead(enabled === true);
    return { data: enabled ? state.blockedExt : undefined };
  },
  useRestoreTaskExtensions: () => ({ mutate: state.restore, isPending: false }),
}));
// Their presence and custom status (#7898 row 4).
vi.mock("@/lib/presence/presence-store", () => ({
  usePresenceOf: () => state.presence,
}));
vi.mock("@repo/hooks/standings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/standings")>()),
  useStandings: (metric: string | null) => ({
    windowOptions: [],
    window: "semester",
    totalOf: () => 212,
    rankOf: () => (metric ? 3 : null),
    tiedOf: () => 1,
    onBoard: () => true,
    size: 47,
    figure: (total: number) => `${total}`,
    isLoading: false,
    isError: state.standingsFailed,
    refetch: vi.fn(),
  }),
}));

import { Linking } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FrappClientProvider } from "@repo/hooks";
import { useRouter } from "expo-router";
import { DIRECTORY_WORDS as WORDS } from "@repo/hooks";
import { REMOVE_CONFIRM_BODY } from "@repo/hooks/member-removal-copy";
import { POINTS_LEDGER_WORDS } from "@repo/hooks/points-tools";
import { MEMBER_ROLES_WORDS } from "@repo/hooks/member-roles";
import { nameCardColour } from "@repo/hooks/name-card";
import { person } from "@repo/theme/paper";
import {
  DEFAULT_POINT_WORDS,
  MEMBER_CONTACT_COPY,
  TASK_EXTENSION_COPY,
} from "@repo/validation";
import { MemberPointsScreen } from "@/frapp/directory/member-points-screen";
import { MemberScreen } from "@/frapp/directory/member-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const ROLES = ["r1", "r2", "r3", "r4", "r5"].map((id, index) => ({
  id,
  name: `Role ${index + 1}`,
}));

function directory(overrides: Record<string, unknown> = {}) {
  return {
    status: "ready",
    read: {
      data: [{ user_id: "u1" }],
      isFetching: false,
      isError: false,
      refetch: state.refetch,
    },
    chapterName: "Northfield",
    classWord: "Pledge class",
    orderWord: "Bond number",
    pointWords: DEFAULT_POINT_WORDS,
    classNameOf: (id: string | null) => (id ? "Fall 2024" : null),
    placeOf: () => 7,
    viewerId: "me",
    counts: { actives: 47, newMembers: 0, alumni: 212, all: 47, invited: 0 },
    can: { invite: false, giveRole: false, seesPhoneReach: false },
    modules: { points: true, service: true },
    roles: ROLES,
    includes: () => true,
    givableRoles: ROLES,
    givableRolesFor: () => ROLES,
    takeableRolesFor: () => ROLES,
    reachOf: () => undefined,
    titleOf: () => "Recruitment Chair",
    heldRolesOf: () => ROLES,
    rowFor: () => null,
    invited: { status: "ready", waiting: [], recent: [] },
    ...overrides,
  };
}

const COLE = {
  id: "m-u1",
  user_id: "u1",
  display_name: "Cole Hartman",
  role_ids: ["r1", "r2", "r3", "r4", "r5"],
  is_alumni: false,
  has_completed_onboarding: true,
  created_at: "2026-09-01T00:00:00Z",
  pledge_class_id: "c1",
  order_number: 7,
  graduation_year: 2027,
  major: "Finance",
  phone: "+15185550142",
  email: "cole@example.edu",
  viewer_can_remove: false,
  viewer_can_edit_profile: false,
};

let tree: ReactTestRenderer | undefined;
const draw = async (screen = <MemberScreen userId="u1" />) => {
  await act(async () => {
    tree = create(
      <QueryClientProvider client={new QueryClient()}>
        <FrappClientProvider client={{ GET: state.get } as never}>
          <FrappUi>{screen}</FrappUi>
        </FrappClientProvider>
      </QueryClientProvider>,
    );
  });
};
const text = () => screenText(tree!);
const labels = () =>
  tree!.root
    .findAll(
      (node) =>
        typeof node.props.onPress === "function" &&
        typeof node.props.accessibilityLabel === "string",
    )
    .map((node) => node.props.accessibilityLabel as string);
const menuRows = () =>
  tree!.root
    .findAll((node) => node.props.accessibilityRole === "menuitem")
    .filter((node) => typeof node.props.onPress === "function")
    .map((node) => node.props.accessibilityLabel as string);
const pressMenu = async (label: string) => {
  const node = tree!.root.find(
    (each) =>
      each.props.accessibilityRole === "menuitem" &&
      each.props.accessibilityLabel === label &&
      typeof each.props.onPress === "function",
  );
  await act(async () => node.props.onPress());
};
const checkbox = (label: string) =>
  tree!.root.find(
    (node) =>
      node.props.accessibilityRole === "checkbox" &&
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === "function",
  );
const press = async (label: string | RegExp) => {
  // The one on top: a sheet's own Close or Back, over what it covers.
  const node = tree!.root
    .findAll(
      (each) =>
        typeof each.props.onPress === "function" &&
        typeof each.props.accessibilityLabel === "string" &&
        (typeof label === "string"
          ? each.props.accessibilityLabel === label
          : label.test(each.props.accessibilityLabel)),
    )
    .at(-1)!;
  await act(async () =>
    node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
  );
};
/** The card's last chip, which its own words name. */
const pressMore = async (label: string) => {
  const node = tree!.root
    .findAll(
      (each) =>
        typeof each.props.onPress === "function" &&
        each.props.accessibilityRole === "button" &&
        !each.props.accessibilityLabel &&
        screenText({ root: each } as never) === label,
    )
    .at(0)!;
  await act(async () => node.props.onPress());
};

beforeEach(() => {
  state.standingsFailed = false;
  state.readError = undefined;
  vi.clearAllMocks();
  state.dir = directory();
  state.profile = { ...COLE };
  state.blockIds = new Set();
  state.permissions = [];
  state.memberPoints = undefined;
  state.blockedExt = [];
  state.myRing = "stable";
  state.memberRing = "stable";
  state.tasksModule = true;
  state.presence = { status: null, line: null };
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("a member's page on the phone", () => {
  it("goes to your own Profile when a link names you", async () => {
    await draw(<MemberScreen userId="me" />);
    expect(tree!.root.findByType("Redirect" as never).props.href).toBe(
      "/profile",
    );
  });

  it("says who they are on their card, then what they share", async () => {
    await draw();
    const shown = text();
    expect(shown).toContain("Cole Hartman");
    expect(shown).toContain("Finance, 2027");
    expect(labels()).toContain(WORDS.message);
    // The class and the year are one line; the fraternal order is the
    // Directory's to show, not the page's.
    expect(shown).toContain("Fall 2024, graduating 2027");
    expect(shown).not.toContain("Bond number");
    expect(shown).toContain("(518) 555-0142");
    expect(shown).toContain("Role 3");
    expect(shown).not.toContain("Role 4");
    // Points: the total alone, its place as the word a tap shows.
    expect(shown).toContain("212");
    expect(shown).not.toContain(WORDS.placeOf(3, 47));
    expect(labels()).toContain(WORDS.placeOf(3, 47));
  });

  it("cuts their card from the color behind their letters", async () => {
    await draw();
    const card = tree!.root.findAll(
      ({ props: { testID } }) => testID === "name-card.frame",
    )[0]!;
    expect(card.props.style).toContainEqual(
      expect.objectContaining({
        backgroundColor: person[nameCardColour(COLE.user_id)].near,
      }),
    );
  });

  it("keeps their real name on the card, the nickname in the line under it (#8231)", async () => {
    state.profile = { ...COLE, nickname: "Hart" };
    await draw();
    expect(text()).toContain("Cole Hartman");
    expect(text()).toContain(`${WORDS.goesBy("Hart")}, 2027`);
  });

  it("shows their bio, pronouns and since when, their custom status and More details (#7898 rows 3, 4)", async () => {
    state.profile = {
      ...COLE,
      bio: "Runs the grill at every tailgate.",
      pronouns: "he/him",
      custom_fields: [
        { field_id: "f1", label: "T-shirt size", type: "text", value: "L" },
        { field_id: "f2", label: "Allergies", type: "text", value: "  " },
      ],
    };
    state.presence = { status: "idle", line: "At practice till 6" };
    await draw();
    const shown = text();
    expect(shown).toContain("At practice till 6");
    expect(shown).toContain("Runs the grill at every tailgate.");
    expect(shown).toContain(WORDS.pronouns);
    expect(shown).toContain("he/him");
    expect(shown).toContain(WORDS.memberSince);
    expect(shown).toContain("September 2026");
    // More details join the one list, under no heading of their own.
    expect(shown).not.toContain(WORDS.moreDetails);
    expect(shown).toContain("T-shirt size");
    // An empty answer is left out.
    expect(shown).not.toContain("Allergies");
  });

  it("holds the page's shape while they load", async () => {
    state.profile = undefined;
    await draw();
    expect(
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityRole === "progressbar" &&
          node.props.accessibilityLabel === WORDS.memberLoading,
      ).length,
    ).toBeGreaterThan(0);
    expect(labels()).not.toContain(WORDS.message);
  });

  it("tells someone who left from a read that failed, which it reads again", async () => {
    state.profile = undefined;
    state.readError = { statusCode: 404 };
    await draw();
    expect(text()).toContain(WORDS.memberGone);
    act(() => tree!.unmount());
    state.readError = new TypeError("Network request failed");
    await draw();
    expect(text()).toContain(WORDS.memberFailed);
    expect(text()).not.toContain(WORDS.memberGone);
    state.refetch.mockClear();
    await press("Try again");
    expect(state.refetch).toHaveBeenCalled();
  });

  it("puts Call, Text and Email over the facts, each only with something to reach", async () => {
    await draw();
    await press(WORDS.call);
    expect(Linking.openURL).toHaveBeenLastCalledWith("tel:+15185550142");
    await press(WORDS.text);
    expect(Linking.openURL).toHaveBeenLastCalledWith("sms:+15185550142");
    await press(WORDS.email);
    expect(Linking.openURL).toHaveBeenLastCalledWith("mailto:cole@example.edu");
    vi.mocked(Linking.openURL).mockRejectedValueOnce(new Error("no app"));
    await press(WORDS.text);
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: MEMBER_CONTACT_COPY.textFailed }),
    );
    act(() => tree!.unmount());
    state.profile = { ...COLE, phone: null };
    await draw();
    expect(labels()).not.toContain(WORDS.call);
    expect(labels()).toContain(WORDS.email);
  });

  it("offers Call, Text and Copy on the number, and Email and Copy on the email", async () => {
    await draw();
    await press(/^Phone, /);
    expect(menuRows()).toEqual([
      WORDS.call,
      WORDS.text,
      MEMBER_CONTACT_COPY.copyPhone,
    ]);
    await pressMenu(WORDS.call);
    expect(Linking.openURL).toHaveBeenCalledWith("tel:+15185550142");
    await press(/^Phone, /);
    await pressMenu(WORDS.text);
    expect(Linking.openURL).toHaveBeenCalledWith("sms:+15185550142");
    await press(/^Email, /);
    expect(menuRows()).toEqual([WORDS.email, MEMBER_CONTACT_COPY.copyEmail]);
    await pressMenu(MEMBER_CONTACT_COPY.copyEmail);
    const { setStringAsync } = await import("expo-clipboard");
    expect(setStringAsync).toHaveBeenCalledWith("cole@example.edu");
  });

  it("shows the rest of the roles behind N more", async () => {
    await draw();
    await pressMore(WORDS.moreRoles(2));
    expect(text()).toContain("Role 5");
  });

  it("shows a member holding 14 roles as three, then 11 more (3D7 scale)", async () => {
    const held = Array.from({ length: 14 }, (_, i) => ({
      id: `h${i}`,
      name: `Director of Alumni Relations and Chapter Advancement ${i + 1}`,
    }));
    state.dir = directory({ heldRolesOf: () => held, roles: held });
    state.profile = { ...COLE, role_ids: held.map((role) => role.id) };
    await draw();
    expect(text()).toContain(held[2]!.name);
    expect(text()).not.toContain(held[3]!.name);
    await pressMore(WORDS.moreRoles(11));
    expect(text()).toContain(held[13]!.name);
  });

  it("opens the conversation from Message", async () => {
    await draw();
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

  it("gives an alumnus Email on their email, and no points", async () => {
    state.profile = {
      ...COLE,
      is_alumni: true,
      current_company: "Halden Partners",
      current_city: "Chicago",
    };
    state.dir = directory({ includes: () => false });
    await draw();
    await press(/^Email, /);
    expect(menuRows()).toEqual([WORDS.email, MEMBER_CONTACT_COPY.copyEmail]);
    await pressMenu(WORDS.email);
    expect(Linking.openURL).toHaveBeenCalledWith("mailto:cole@example.edu");
    expect(text()).toContain("Halden Partners");
    expect(text()).not.toContain(WORDS.points(DEFAULT_POINT_WORDS));
  });

  it("gives a member who may do nothing rare Message and Copy, then Block (#7898 row 6)", async () => {
    await draw();
    await press(/^More for/);
    expect(menuRows()).toEqual([
      WORDS.message,
      MEMBER_CONTACT_COPY.copyPhone,
      "Block Cole Hartman",
    ]);
    await pressMenu(MEMBER_CONTACT_COPY.copyPhone);
    const { setStringAsync } = await import("expo-clipboard");
    expect(setStringAsync).toHaveBeenCalledWith("+15185550142");
  });

  it("lists an officer's rare actions with Remove last, and asks before removing", async () => {
    state.dir = directory({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
    });
    state.profile = {
      ...COLE,
      viewer_can_remove: true,
      viewer_can_edit_profile: true,
    };
    await draw();
    await press(/^More for/);
    expect(menuRows()).toEqual([
      WORDS.roles,
      WORDS.editNameAndYear,
      "Block Cole Hartman",
      WORDS.removeFrom("Northfield"),
    ]);
    await press(WORDS.removeFrom("Northfield"));
    expect(text()).toContain(WORDS.removeTitle("Cole Hartman", "Northfield"));
    expect(text()).toContain(REMOVE_CONFIRM_BODY);
    expect(state.remove).not.toHaveBeenCalled();
    await press(WORDS.remove);
    expect(state.remove).toHaveBeenCalledWith("m-u1", expect.anything());
    // Once they are gone their page goes too.
    const removed = state.remove.mock.calls[0]![1] as {
      onSuccess?: () => void;
    };
    vi.mocked(useRouter)().canGoBack = vi.fn(() => true);
    await act(async () => removed.onSuccess?.());
    expect(vi.mocked(useRouter)().back).toHaveBeenCalled();
  });

  it("shows an officer a member with no base role yet, with Add role", async () => {
    state.dir = directory({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
      roles: [...ROLES, { id: "base", name: "Actives", system_key: "MEMBER" }],
    });
    await draw();
    expect(text()).toContain(WORDS.noBaseRoleYet);
    expect(text()).toContain(WORDS.addRole);
    // Add role opens the same Roles list as "...".
    await pressMore(WORDS.addRole);
    expect(text()).toContain(MEMBER_ROLES_WORDS.title);
    expect(checkbox("Role 1").props.accessibilityState.checked).toBe(true);
  });

  it("keeps an office on the card beside No base role yet", async () => {
    state.dir = directory({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
      heldRolesOf: () => [{ id: "r1", name: "Recruitment Chair" }],
      roles: [...ROLES, { id: "base", name: "Actives", system_key: "MEMBER" }],
    });
    await draw();
    expect(text()).toContain(WORDS.noBaseRoleYet);
    expect(text()).toContain("Recruitment Chair");
  });

  describe("Roles, the list that gives and takes (#7898 row 1)", () => {
    beforeEach(() => {
      const mayChange = [...ROLES.slice(1), { id: "r6", name: "Role 6" }];
      state.dir = directory({
        can: { invite: false, giveRole: true, seesPhoneReach: false },
        roles: [...ROLES, { id: "r6", name: "Role 6" }],
        givableRolesFor: () => mayChange,
        takeableRolesFor: () => mayChange,
      });
      state.updateRoles.mockResolvedValue({});
      state.give.mockResolvedValue([
        { member_id: "m-u1", outcome: "given", message: "Given" },
      ]);
    });

    it("ticks what they hold, gives a role and takes one", async () => {
      await draw();
      await press(/^More for/);
      await press(WORDS.roles);
      expect(checkbox("Role 2").props.accessibilityState.checked).toBe(true);
      expect(checkbox("Role 6").props.accessibilityState.checked).toBe(false);
      // A give adds the one role on the server, never a whole list.
      await act(async () => checkbox("Role 6").props.onPress());
      expect(state.give).toHaveBeenCalledWith({
        role_id: "r6",
        member_ids: ["m-u1"],
      });
      expect(state.updateRoles).not.toHaveBeenCalled();
      // A take reads them again and sends that list less the role, so r6
      // (given meanwhile, not yet in the page's copy) is kept.
      state.get.mockResolvedValue({
        data: { role_ids: ["r1", "r2", "r3", "r4", "r5", "r6"] },
        error: undefined,
      });
      await act(async () => checkbox("Role 2").props.onPress());
      expect(state.get).toHaveBeenCalledWith("/v1/members/by-user/{userId}", {
        params: { path: { userId: "u1" } },
      });
      expect(state.updateRoles).toHaveBeenLastCalledWith({
        id: "m-u1",
        role_ids: ["r1", "r3", "r4", "r5", "r6"],
      });
    });

    it("locks a role they hold that the viewer can't change, its word on a tap", async () => {
      await draw();
      await press(/^More for/);
      await press(WORDS.roles);
      expect(
        tree!.root.findAll(
          (node) =>
            node.props.accessibilityRole === "checkbox" &&
            node.props.accessibilityLabel === "Role 1",
        ),
      ).toHaveLength(0);
      expect(labels()).toContain(MEMBER_ROLES_WORDS.lockedWord);
    });
  });

  describe("who sees what in ... (#7898 row 6)", () => {
    it("lists an exec's whole menu in Paul's order", async () => {
      state.dir = directory({
        can: { invite: false, giveRole: true, seesPhoneReach: false },
      });
      state.permissions = ["points:adjust", "tasks:manage"];
      state.blockedExt = [{ user_id: "u1" }];
      state.profile = {
        ...COLE,
        viewer_can_edit_profile: true,
        viewer_can_timeout: true,
        viewer_can_mute: true,
        viewer_can_remove: true,
      };
      await draw();
      await press(/^More for/);
      expect(menuRows()).toEqual([
        WORDS.roles,
        "Adjust points",
        WORDS.restoreExtension,
        WORDS.editNameAndYear,
        "Time out",
        "Mute in all channels",
        "Block Cole Hartman",
        WORDS.removeFrom("Northfield"),
      ]);
    });

    it("gives a committee chair who only sets roles Roles, then Block", async () => {
      state.dir = directory({
        can: { invite: false, giveRole: true, seesPhoneReach: false },
      });
      await draw();
      await press(/^More for/);
      expect(menuRows()).toEqual([WORDS.roles, "Block Cole Hartman"]);
    });

    it("restores extension requests at once, and says so", async () => {
      state.permissions = ["tasks:manage"];
      state.blockedExt = [{ user_id: "u1" }];
      state.restore.mockImplementation(
        (_id: string, { onSuccess }: { onSuccess: () => void }) => onSuccess(),
      );
      await draw();
      // Blocked from asking is said among the facts.
      expect(text()).toContain(TASK_EXTENSION_COPY.blockedWord);
      await press(/^More for/);
      await press(WORDS.restoreExtension);
      expect(state.restore).toHaveBeenCalledWith("u1", expect.anything());
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: TASK_EXTENSION_COPY.restored,
        }),
      );
    });

    it("takes a member off beta at once, for an officer who is on beta", async () => {
      state.profile = { ...COLE, viewer_can_edit_profile: true };
      state.myRing = "beta";
      state.memberRing = "beta";
      state.setRing.mockImplementation(
        (_ask: unknown, { onSuccess }: { onSuccess: () => void }) =>
          onSuccess(),
      );
      await draw();
      await press(/^More for/);
      await press("Take off beta");
      expect(state.setRing).toHaveBeenCalledWith(
        { id: COLE.id, ring: "stable" },
        expect.anything(),
      );
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: "Cole Hartman is off beta" }),
      );
    });

    it("offers no Restore, and reads no blocked list, to a viewer without tasks:manage", async () => {
      state.blockedExt = [{ user_id: "u1" }];
      await draw();
      expect(state.blockedRead).toHaveBeenCalled();
      expect(state.blockedRead).not.toHaveBeenCalledWith(true);
      expect(text()).not.toContain(TASK_EXTENSION_COPY.blockedWord);
      await press(/^More for/);
      expect(menuRows()).not.toContain(WORDS.restoreExtension);
    });

    it("offers no Restore in a chapter with tasks off", async () => {
      state.permissions = ["tasks:manage"];
      state.tasksModule = false;
      state.blockedExt = [{ user_id: "u1" }];
      await draw();
      expect(state.blockedRead).not.toHaveBeenCalledWith(true);
      await press(/^More for/);
      expect(menuRows()).not.toContain(WORDS.restoreExtension);
    });
  });

  describe("moderation (#7529)", () => {
    const moderator = (extra: Record<string, unknown> = {}) => {
      state.profile = {
        ...COLE,
        viewer_can_timeout: true,
        viewer_can_mute: true,
        viewer_can_remove: true,
        ...extra,
      };
    };
    const menuRows = () =>
      tree!.root
        .findAll((node) => node.props.accessibilityRole === "menuitem")
        .filter((node) => typeof node.props.onPress === "function")
        .map((node) => node.props.accessibilityLabel as string);

    it("offers Time out, Mute in all channels and Block before Remove", async () => {
      moderator();
      await draw();
      await press(/^More for/);
      expect(menuRows()).toEqual([
        "Time out",
        "Mute in all channels",
        "Block Cole Hartman",
        WORDS.removeFrom("Northfield"),
      ]);
    });

    it("shows a running timeout and each mute, with Lift, Unmute and Unblock", async () => {
      moderator({
        chat_timeout_until: new Date(Date.now() + 3_600_000).toISOString(),
        chat_mutes: [
          { channel_id: "ch-gen", reason: null },
          { channel_id: null, reason: null },
        ],
      });
      state.blockIds = new Set(["u1"]);
      await draw();
      // The timeout is how they are right now; each mute is a fact.
      expect(text()).toContain("Timed out, 1 hour left");
      expect(text()).toContain("Muted in all channels");
      expect(text()).toContain("Muted in #general");
      await press(/^More for/);
      expect(menuRows()).toEqual([
        "Lift timeout",
        "Unmute in all channels",
        "Unmute in #general",
        "Unblock Cole Hartman",
        WORDS.removeFrom("Northfield"),
      ]);
    });

    it("asks before lifting a timeout, then says it's lifted", async () => {
      moderator({
        chat_timeout_until: new Date(Date.now() + 3_600_000).toISOString(),
      });
      state.lift.mockResolvedValue({});
      await draw();
      await press(/^More for/);
      await press("Lift timeout");
      expect(text()).toContain("Lift Cole Hartman's timeout?");
      expect(state.lift).not.toHaveBeenCalled();
      await press("Lift timeout");
      expect(state.lift).toHaveBeenCalledWith({ memberId: "m-u1" });
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Cole Hartman's timeout is lifted",
        }),
      );
    });

    it("mutes in all channels with no channel to pick", async () => {
      moderator();
      state.mute.mockResolvedValue({});
      await draw();
      await press(/^More for/);
      await press("Mute in all channels");
      expect(text()).toContain("Mute Cole Hartman in all channels");
      expect(text()).not.toContain("Where");
      await press("Mute");
      expect(state.mute).toHaveBeenCalledWith({
        memberId: "m-u1",
        channelId: null,
      });
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Cole Hartman is muted in all channels",
        }),
      );
    });

    it("times out from the sheet chat uses, and says so", async () => {
      moderator();
      state.timeOut.mockResolvedValue({});
      await draw();
      await press(/^More for/);
      await press("Time out");
      expect(text()).toContain("Time out Cole Hartman");
      const commits = tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === "Time out" &&
          typeof node.props.onPress === "function",
      );
      await act(async () =>
        commits.at(-1)!.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
      );
      expect(state.timeOut).toHaveBeenCalledWith(
        expect.objectContaining({ memberId: "m-u1" }),
      );
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Cole Hartman is timed out",
        }),
      );
    });

    it("asks before unmuting in one channel, and unmutes there only", async () => {
      moderator({ chat_mutes: [{ channel_id: "ch-gen", reason: null }] });
      state.unmute.mockResolvedValue({});
      await draw();
      await press(/^More for/);
      await press("Unmute in #general");
      expect(text()).toContain("Unmute Cole Hartman in #general?");
      expect(state.unmute).not.toHaveBeenCalled();
      await press("Unmute in #general");
      expect(state.unmute).toHaveBeenCalledWith({
        memberId: "m-u1",
        channelId: "ch-gen",
      });
    });

    it("asks before blocking and unblocking", async () => {
      state.block.mockImplementation(async (_id, on) => on?.onSuccess?.());
      await draw();
      await press(/^More for/);
      await press("Block Cole Hartman");
      expect(text()).toContain("Block Cole Hartman?");
      await press("Block");
      expect(state.block).toHaveBeenCalledWith("u1", expect.anything());
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Cole Hartman is blocked",
        }),
      );
      act(() => tree!.unmount());
      state.blockIds = new Set(["u1"]);
      state.unblock.mockResolvedValue({});
      await draw();
      await press(/^More for/);
      await press("Unblock Cole Hartman");
      expect(text()).toContain("Unblock Cole Hartman?");
      await press("Unblock");
      expect(state.unblock).toHaveBeenCalledWith("u1");
    });
  });

  describe("another member's points (R15Profile, 3D7)", () => {
    const LEDGER = {
      balance: 212,
      transactions: [
        {
          id: "t1",
          amount: 15,
          category: "MANUAL",
          description: "Ran the philanthropy table",
          created_at: "2026-11-20T15:00:00Z",
        },
      ],
    };

    it("opens a ledger reader the lines behind the number on a page of their own, and Adjust in ... to one who may adjust (#7898 row 6)", async () => {
      state.permissions = ["points:view_all", "points:adjust"];
      state.memberPoints = LEDGER;
      await draw();
      expect(text()).not.toContain("Ran the philanthropy table");
      await press(/^Points, /);
      expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
        "/member-points?member=u1",
      );
      // No loud button on the page.
      expect(labels().some((label) => label.startsWith("Adjust"))).toBe(false);
      await press(/^More for/);
      expect(menuRows()[0]).toMatch(/^Adjust/);
      await press(/^Adjust/);
      expect(text()).toContain("Adjust");
    });

    it("lists every line on their points' page", async () => {
      state.permissions = ["points:view_all"];
      state.memberPoints = LEDGER;
      await draw(<MemberPointsScreen userId="u1" />);
      expect(text()).toContain("Ran the philanthropy table");
      expect(text()).toContain("+15");
    });

    it("says so where the viewer may not read their points", async () => {
      state.memberPoints = LEDGER;
      await draw(<MemberPointsScreen userId="u1" />);
      expect(text()).not.toContain("Ran the philanthropy table");
      expect(text()).toContain(
        POINTS_LEDGER_WORDS.cantView(DEFAULT_POINT_WORDS),
      );
    });

    it("shows none of it on a member points leave out, who is no alumnus", async () => {
      state.permissions = ["points:view_all", "points:adjust"];
      state.memberPoints = LEDGER;
      state.dir = directory({
        includes: (area: string) => area !== "points",
      });
      await draw();
      expect(text()).toContain("Cole Hartman");
      expect(text()).not.toContain(WORDS.points(DEFAULT_POINT_WORDS));
      await press(/^More for/);
      expect(menuRows().some((row) => row.startsWith("Adjust"))).toBe(false);
    });

    it("opens the history when the leaderboard can't be read (#8216)", async () => {
      state.standingsFailed = true;
      state.permissions = ["points:view_all"];
      state.memberPoints = LEDGER;
      await draw();
      await press("Points, History");
      expect(vi.mocked(useRouter)().push).toHaveBeenCalledWith(
        "/member-points?member=u1",
      );
    });

    it("gives anyone else no way into a ledger", async () => {
      state.memberPoints = LEDGER;
      await draw();
      expect(labels().some((label) => label.startsWith("Points, "))).toBe(
        false,
      );
      expect(text()).not.toContain("Ran the philanthropy table");
    });
  });
});
