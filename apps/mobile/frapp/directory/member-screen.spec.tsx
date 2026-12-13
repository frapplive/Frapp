import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A member's page on the phone (#6454 step 3D3; R8Phones, R15Directory),
 * web's `member-pane.spec.tsx` as a screen: it reads like a contact
 * (Message, Call and Text, the facts with Copy, roles three then "N more",
 * Points with a place), an alumnus has Email and no points, and the "..."
 * lists only what the viewer may do, Remove last and asked first.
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
  block: vi.fn(),
  unblock: vi.fn(),
  toast: vi.fn(),
  permissions: [] as string[],
  memberPoints: undefined as unknown,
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
vi.mock("@repo/hooks/gone-after-recheck", () => ({
  useGoneAfterRecheck: () => false,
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
  useMemberByUserId: () => ({ data: state.profile, isError: false }),
  useTimeOutMember: () => ({ mutateAsync: state.timeOut, isPending: false }),
  useLiftChatTimeout: () => ({ mutateAsync: state.lift, isPending: false }),
  useMuteMember: () => ({ mutateAsync: state.mute, isPending: false }),
  useUnmuteMember: () => ({ mutateAsync: state.unmute, isPending: false }),
  useBlockMember: () => ({ mutate: state.block, isPending: false }),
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
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/frapp/ui/toast")>()),
  toast: state.toast,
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
  useMemberByUserId: () => ({ data: state.profile, isError: false }),
  useCorrectMemberProfile: () => ({ mutate: vi.fn(), isPending: false }),
  useGiveRole: () => ({ mutate: vi.fn(), isPending: false }),
  useRemoveMember: () => ({ mutate: state.remove, isPending: false }),
}));
vi.mock("@repo/hooks/standings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/standings")>()),
  useStandings: (metric: string | null) => ({
    windowOptions: [],
    window: "semester",
    totalOf: () => 212,
    rankOf: () => (metric ? 3 : null),
    tiedOf: () => 1,
    figure: (total: number) => `${total}`,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

import { Linking } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FrappClientProvider } from "@repo/hooks";
import { useRouter } from "expo-router";
import { DIRECTORY_WORDS as WORDS } from "@repo/hooks";
import { REMOVE_CONFIRM_BODY } from "@repo/hooks/member-removal-copy";
import { DEFAULT_POINT_WORDS, MEMBER_CONTACT_COPY } from "@repo/validation";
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
    read: { data: [] },
    chapterName: "Northfield",
    classWord: "Pledge class",
    classNameOf: (id: string | null) => (id ? "Fall 2024" : null),
    placeOf: () => 7,
    viewerId: "me",
    counts: { actives: 47, alumni: 212, invited: 0 },
    can: { invite: false, giveRole: false, seesPhoneReach: false },
    modules: { points: true, service: true },
    roles: ROLES,
    givableRoles: ROLES,
    givableRolesFor: () => ROLES,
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
const draw = async () => {
  await act(async () => {
    tree = create(
      <QueryClientProvider client={new QueryClient()}>
        <FrappClientProvider client={{} as never}>
          <FrappUi>
            <MemberScreen userId="u1" />
          </FrappUi>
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
const press = async (label: string | RegExp) => {
  const node = tree!.root.find(
    (each) =>
      typeof each.props.onPress === "function" &&
      typeof each.props.accessibilityLabel === "string" &&
      (typeof label === "string"
        ? each.props.accessibilityLabel === label
        : label.test(each.props.accessibilityLabel)),
  );
  await act(async () =>
    node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  state.dir = directory();
  state.profile = { ...COLE };
  state.blockIds = new Set();
  state.permissions = [];
  state.memberPoints = undefined;
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("a member's page on the phone", () => {
  it("reads like a contact: their title, Message, Call and Text, the facts, roles and points", async () => {
    await draw();
    const shown = text();
    expect(shown).toContain("Cole Hartman");
    expect(shown).toContain("Recruitment Chair");
    expect(labels()).toEqual(
      expect.arrayContaining([WORDS.message, WORDS.call, WORDS.text]),
    );
    expect(shown).toContain("Fall 2024, number 7");
    expect(shown).toContain("(518) 555-0142");
    expect(shown).toContain("Role 3");
    expect(shown).not.toContain("Role 4");
    expect(shown).toContain(WORDS.pointsLine("212", WORDS.placeOf(3, 47)));
  });

  it("calls and texts the number, and copies the email and the number", async () => {
    await draw();
    await press(WORDS.call);
    expect(Linking.openURL).toHaveBeenCalledWith("tel:+15185550142");
    await press(WORDS.text);
    expect(Linking.openURL).toHaveBeenCalledWith("sms:+15185550142");
    expect(labels()).toEqual(
      expect.arrayContaining([
        MEMBER_CONTACT_COPY.copyEmail,
        MEMBER_CONTACT_COPY.copyPhone,
      ]),
    );
  });

  it("shows the rest of the roles behind N more", async () => {
    await draw();
    await press(WORDS.moreRoles(2));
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
    await press(WORDS.moreRoles(11));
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
      "/x/channel?channel=dm1",
    );
  });

  it("gives an alumnus Email instead of Call and Text, and no points", async () => {
    state.profile = {
      ...COLE,
      is_alumni: true,
      current_company: "Halden Partners",
      current_city: "Chicago",
    };
    await draw();
    expect(labels()).toContain(WORDS.email);
    expect(labels()).not.toContain(WORDS.call);
    expect(text()).toContain("Halden Partners");
    expect(text()).not.toContain(WORDS.points(DEFAULT_POINT_WORDS));
  });

  it("gives a member who may do nothing rare only Block behind ...", async () => {
    await draw();
    await press(/^More for/);
    expect(labels()).toContain("Block Cole Hartman");
    expect(labels()).not.toContain(WORDS.editNameAndYear);
    expect(labels()).not.toContain("Time out");
  });

  it("goes down to your Profile tab when the page is yours (#7546)", async () => {
    state.dir = directory({ viewerId: "u1" });
    await draw();
    expect(vi.mocked(useRouter)().dismissTo).toHaveBeenCalledWith(
      "/x/profile",
    );
    // Nothing about you is drawn as someone else's page meanwhile.
    expect(labels().some((label) => label.startsWith("More for"))).toBe(false);
    expect(labels()).not.toContain(WORDS.call);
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
    const rows = labels();
    const edit = rows.indexOf(WORDS.editNameAndYear);
    const give = rows.indexOf(WORDS.giveRole);
    const remove = rows.indexOf(WORDS.removeFrom("Northfield"));
    expect(edit).toBeGreaterThan(-1);
    expect(give).toBeGreaterThan(edit);
    expect(remove).toBeGreaterThan(give);
    await press(WORDS.removeFrom("Northfield"));
    expect(text()).toContain(WORDS.removeTitle("Cole Hartman", "Northfield"));
    expect(text()).toContain(REMOVE_CONFIRM_BODY);
    expect(state.remove).not.toHaveBeenCalled();
    await press(WORDS.remove);
    expect(state.remove).toHaveBeenCalledWith("m-u1", expect.anything());
  });

  it("shows an officer a member with no base role yet, with Add role", async () => {
    state.dir = directory({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
      roles: [...ROLES, { id: "base", name: "Actives", system_key: "MEMBER" }],
    });
    await draw();
    expect(text()).toContain(WORDS.noBaseRoleYet);
    expect(labels()).toContain(WORDS.addRole);
  });

  describe("moderation (#7529), as web's pane", () => {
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
        chat_timeout_reason: "Spam",
        chat_mutes: [
          { channel_id: "ch-gen", reason: "Off topic" },
          { channel_id: null, reason: null },
        ],
      });
      state.blockIds = new Set(["u1"]);
      await draw();
      expect(text()).toMatch(/Timed out until .* · Spam/);
      expect(text()).toContain("Muted in all channels");
      expect(text()).toContain("Muted in #general · Off topic");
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
      expect(state.toast).toHaveBeenCalledWith({
        line: "Cole Hartman's timeout is lifted",
      });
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
        reason: "",
      });
      expect(state.toast).toHaveBeenCalledWith({
        line: "Cole Hartman is muted in all channels",
      });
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
      expect(state.toast).toHaveBeenCalledWith({
        line: "Cole Hartman is timed out",
      });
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
      state.block.mockImplementation(
        (_id: string, { onSuccess }: { onSuccess: () => void }) => onSuccess(),
      );
      await draw();
      await press(/^More for/);
      await press("Block Cole Hartman");
      expect(text()).toContain("Block Cole Hartman?");
      await press("Block");
      expect(state.block).toHaveBeenCalledWith("u1", expect.anything());
      expect(state.toast).toHaveBeenCalledWith({
        line: "Cole Hartman is blocked",
      });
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

  describe("another member's points (R15Profile, 3D7), as web's pane", () => {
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

    it("shows a ledger reader the lines behind the number, and Adjust to one who may adjust", async () => {
      state.permissions = ["points:view_all", "points:adjust"];
      state.memberPoints = LEDGER;
      await draw();
      expect(text()).toContain("History");
      expect(text()).toContain("Ran the philanthropy table");
      expect(text()).toContain("+15");
      expect(labels().some((label) => label.startsWith("Adjust"))).toBe(true);
    });

    it("shows anyone else no ledger", async () => {
      state.memberPoints = LEDGER;
      await draw();
      expect(text()).not.toContain("Ran the philanthropy table");
    });
  });
});
