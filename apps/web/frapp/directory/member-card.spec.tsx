import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FrappClientProvider } from "@repo/hooks";
import { nameCardColour } from "@repo/hooks/name-card";
import { inShell, shown, spotOf } from "@/tests/in-shell";
import { memberPointsAddress } from "../shell/pages";
import { moveTo } from "../shell/screen-history";
import { MemberCard } from "./member-card";
import { MemberPoints } from "./member-points";

/**
 * A member's card (#6454, #9146): who they are on their name card, then a
 * short contact's facts; an alumnus leads with where they are now, the
 * officer's "..." holds only what they may do, and Remove asks first.
 */

const state = vi.hoisted(() => ({
  member: undefined as Record<string, unknown> | undefined,
  memberError: false,
  /** What the card and the points read the chapter's people from. */
  dir: undefined as unknown,
  dm: vi.fn(),
  remove: vi.fn(),
  correct: vi.fn(),
  give: vi.fn(),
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
  adjust: vi.fn(),
  setRoles: vi.fn(),
  // The fresh read a take makes first (`useTakeRole`).
  get: vi.fn(),
  tasksModule: true,
  /** Each read of the blocked-from-extensions list, by whether it runs. */
  blockedRead: vi.fn(),
  restore: vi.fn(),
  myRing: undefined as string | undefined,
  memberRing: undefined as string | undefined,
  setRing: vi.fn(),
  blockedFromExtensions: [] as { user_id: string }[],
  presenceLine: null as string | null,
}));

vi.mock("./use-chapter-directory", () => ({
  useChapterDirectory: () => state.dir,
}));
vi.mock("../chat/chapter-modules", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../chat/chapter-modules")>()),
  useChapterModules: () => ({
    status: "ready",
    isEnabled: (key: string) => key !== "tasks" || state.tasksModule,
    retry: vi.fn(),
  }),
}));
// Their presence and custom status, as chat's members list reads them.
vi.mock("@/lib/providers/chapter-presence-provider", () => ({
  useChapterPresenceContext: () => ({
    isReady: true,
    statusOf: () => "idle",
    lineOf: () => state.presenceLine,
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
// Restore extension requests (#6096), for whoever manages tasks.
vi.mock("@repo/hooks/use-task-extensions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-task-extensions")>()),
  useBlockedFromExtensions: (options: { enabled?: boolean }) => {
    state.blockedRead(options.enabled === true);
    return { data: options.enabled ? state.blockedFromExtensions : undefined };
  },
  useRestoreTaskExtensions: () => ({ mutate: state.restore, isPending: false }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMemberDisplayNames: () => ({
    nameFor: () => null,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
  // The moderation forms' writes (#7529), as chat's forms read them.
  useMemberByUserId: () => ({
    data: state.member,
    isError: state.memberError,
    error: state.memberError ? { statusCode: 404 } : null,
  }),
  useTimeOutMember: () => ({ mutateAsync: state.timeOut, isPending: false }),
  useLiftChatTimeout: () => ({ mutateAsync: state.lift, isPending: false }),
  useMuteMember: () => ({ mutateAsync: state.mute, isPending: false }),
  useUnmuteMember: () => ({ mutateAsync: state.unmute, isPending: false }),
  useBlockMember: () => ({ mutateAsync: state.block, isPending: false }),
  useUnblockMember: () => ({ mutateAsync: state.unblock, isPending: false }),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
// The ask-first forms read these at their own paths (`@repo/hooks/ask-first`).
vi.mock("@repo/hooks/use-chat-timeout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-timeout")>()),
  useLiftChatTimeout: () => ({ mutateAsync: state.lift, isPending: false }),
  useUnmuteMember: () => ({ mutateAsync: state.unmute, isPending: false }),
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
  useAdjustPoints: () => ({
    mutateAsync: state.adjust,
    isPending: false,
    reset: vi.fn(),
  }),
}));
// The page's Message reads these at their own paths (`useMemberMessage`).
vi.mock("@repo/hooks/use-chat-safety", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-safety")>()),
  useUnblockMember: () => ({ mutateAsync: state.unblock, isPending: false }),
  useBlockedUserIds: () => ({
    ids: state.blockIds,
    status: "ready",
    isPaused: false,
    isRetrying: false,
    retry: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat")>()),
  useGetOrCreateDm: () => ({ mutate: state.dm, isPending: false }),
  // The viewer's channels, which name a mute's channel.
  useChannels: () => ({ data: [{ id: "ch-gen", name: "general" }] }),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberByUserId: () => ({
    data: state.member,
    isError: state.memberError,
    error: state.memberError ? { statusCode: 404 } : null,
  }),
  useCorrectMemberProfile: () => ({ mutate: state.correct, isPending: false }),
  // Give role's sheet calls `mutate`; the Roles list's tick, `mutateAsync`.
  useGiveRole: () => ({
    mutate: state.give,
    mutateAsync: state.give,
    isPending: false,
  }),
  // The Roles list's take (`useTakeRole`).
  useUpdateMemberRoles: () => ({
    mutateAsync: state.setRoles,
    isPending: false,
  }),
  useRemoveMember: () => ({ mutate: state.remove, isPending: false }),
  // The members Adjust can pick from.
  useMembers: () => ({ data: [state.member].filter(Boolean) }),
}));
vi.mock("@repo/hooks/standings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/standings")>()),
  useStandings: (metric: string | null) => ({
    windowOptions: [],
    window: "semester",
    totalOf: () => (metric ? 212 : 0),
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

const COLE = {
  id: "m-cole",
  user_id: "11111111-1111-4111-8111-111111111111",
  display_name: "Cole Hartman",
  role_ids: ["rec", "cab", "act", "a", "b", "c"],
  is_alumni: false,
  has_completed_onboarding: true,
  created_at: "2025-09-01T12:00:00Z",
  pledge_class_id: "c1",
  order_number: 7,
  graduation_year: 2027,
  major: "Finance",
  birthday_month: 3,
  birthday_day: 4,
  phone: "+15185550142",
  email: "cole.hartman@example.edu",
  pronouns: "he/him",
  bio: "Runs the spring rush table.",
};

function dir(overrides: Record<string, unknown> = {}) {
  const roles = ["rec", "cab", "act", "a", "b", "c"].map((id) => ({
    id,
    name: `Role ${id}`,
  }));
  return {
    status: "ready",
    coming: false,
    viewerId: "22222222-2222-4222-8222-222222222222",
    chapterName: "Northfield",
    classWord: "Pledge class",
    orderWord: "Bond number",
    pointWords: {
      point: "point",
      points: "points",
      Point: "Point",
      Points: "Points",
    },
    classNameOf: (id: string | null) => (id === "c1" ? "Fall 2024" : null),
    placeOf: () => 7,
    counts: { actives: 47, newMembers: 0, alumni: 212, all: 47, invited: 0 },
    can: { invite: false, giveRole: false, seesPhoneReach: false },
    modules: { points: true, service: false },
    roles,
    includes: () => true,
    givableRoles: [],
    givableRolesFor: () => [],
    takeableRolesFor: () => [],
    invited: { status: "ready", waiting: [], recent: [] },
    reachOf: () => undefined,
    titleOf: () => "Recruitment Chair",
    heldRolesOf: (ids: string[]) => roles.filter((r) => ids.includes(r.id)),
    read: {
      data: [COLE],
      isSuccess: true,
      isError: false,
      dataUpdatedAt: 1,
      errorUpdatedAt: 0,
      isFetching: false,
      refetch: () => Promise.resolve(),
    },
    rowFor: (userId: string) =>
      userId === COLE.user_id
        ? {
            member: COLE,
            name: "Cole Hartman",
            line: "Recruitment Chair · Fall 2024",
            lineReady: true,
            pending: false,
          }
        : null,
    ...overrides,
  } as never;
}

const Providers = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    <FrappClientProvider client={{ GET: state.get } as never}>
      {children}
    </FrappClientProvider>
  </QueryClientProvider>
);

/** The card on a page of the shell's, with what it opens beside that page. */
function open(overrides: Record<string, unknown> = {}, props = {}) {
  state.dir = dir(overrides);
  return inShell({
    at: "/chat",
    wrapper: Providers,
    draw: ({ address }) =>
      address === "/chat" ? (
        <MemberCard
          userId={COLE.user_id}
          dir={state.dir as never}
          onClose={vi.fn()}
          {...props}
        />
      ) : address.startsWith("/members") ? (
        <MemberPoints />
      ) : (
        <p>At {address}</p>
      ),
  });
}

beforeEach(() => {
  state.standingsFailed = false;
  vi.clearAllMocks();
  state.member = { ...COLE };
  state.memberError = false;
  state.blockIds = new Set();
  state.permissions = [];
  state.memberPoints = undefined;
  state.blockedFromExtensions = [];
  state.myRing = "stable";
  state.memberRing = "stable";
  state.presenceLine = null;
  state.tasksModule = true;
  state.setRoles.mockResolvedValue({});
});

describe("MemberCard", () => {
  it("is cut from the color behind their letters", () => {
    const { container } = open();
    expect(container.querySelector(".ui-name-card-frame")).toHaveClass(
      `ui-name-card-frame--color-${nameCardColour(COLE.user_id)}`,
    );
  });

  it("reads like a short contact: Message, bio, facts, roles, points", () => {
    open();
    expect(
      screen.getByRole("heading", { level: 2, name: "Cole Hartman" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Finance, 2027")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Message" })).toBeInTheDocument();
    // A phone link has nowhere to go on a computer (Paul, 2026-12-17): the
    // number copies instead.
    expect(screen.queryByRole("link", { name: "Call" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Text" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Call" })).toBeNull();
    // Each fact a short line (#7898 row 4): class and year as one, without
    // the fraternal order the Directory sorts by, pronouns, and when they
    // joined.
    const facts = screen.getByRole("list", { name: "Cole Hartman" });
    expect(facts).toHaveTextContent("Pledge classFall 2024, graduating 2027");
    expect(facts).not.toHaveTextContent("Graduating");
    expect(facts).not.toHaveTextContent("Bond number");
    expect(facts).toHaveTextContent("Pronounshe/him");
    expect(facts).toHaveTextContent("Member sinceSeptember 2025");
    expect(screen.queryByText(/number 7/)).toBeNull();
    expect(screen.getByText("March 4")).toBeInTheDocument();
    expect(screen.getByText("Runs the spring rush table.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Copy email" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Copy phone number" }),
    ).toBeInTheDocument();
    // The email opens a draft; the number only copies on a computer.
    expect(within(facts).getAllByRole("link")).toHaveLength(1);
    expect(within(facts).getByRole("link")).toHaveAttribute(
      "href",
      expect.stringMatching(/^mailto:/),
    );
    // Three roles, then the rest behind "3 more".
    expect(screen.getByText("Role rec")).toBeInTheDocument();
    expect(screen.queryByText("Role a")).toBeNull();
    expect(screen.getByRole("button", { name: "3 more" })).toBeInTheDocument();
    // Points is the total, last in the facts; the place is its hover word,
    // never "212 · 3rd".
    expect(within(facts).getAllByRole("listitem").at(-1)).toHaveTextContent(
      "Points212, 3rd of 47",
    );
    expect(screen.queryByText(/212 ·/)).toBeNull();
  });

  it("says how they are under their name, in their own words where they gave some", () => {
    const { unmount } = open();
    expect(screen.getByText("Idle")).toBeInTheDocument();
    unmount();
    state.presenceLine = "At practice till 6";
    open();
    expect(screen.getByText("At practice till 6")).toBeInTheDocument();
    expect(screen.queryByText("Idle")).toBeNull();
  });

  it("lists the chapter's More details they may see with their facts", () => {
    state.member = {
      ...COLE,
      custom_fields: [
        { field_id: "f1", label: "T-shirt size", type: "select", value: "L" },
        { field_id: "f2", label: "Allergies", type: "text", value: "  " },
        { field_id: "f3", label: "Drives", type: "boolean", value: "true" },
      ],
    };
    open();
    const facts = screen.getByRole("list", { name: "Cole Hartman" });
    expect(facts).toHaveTextContent("T-shirt sizeL");
    expect(facts).toHaveTextContent("DrivesYes");
    expect(facts).not.toHaveTextContent("Allergies");
    expect(screen.queryByText("More details")).toBeNull();
  });

  it("shows a member holding 14 roles as three, then 11 more (3D7 scale)", async () => {
    const ids = Array.from({ length: 14 }, (_, i) => `r${i}`);
    const roles = ids.map((id, i) => ({
      id,
      name: `Director of Alumni Relations and Chapter Advancement ${i + 1}`,
    }));
    state.member = { ...COLE, role_ids: ids };
    open({ heldRolesOf: () => roles, roles });
    expect(screen.getByText(roles[0]!.name)).toBeInTheDocument();
    expect(screen.getByText(roles[2]!.name)).toBeInTheDocument();
    expect(screen.queryByText(roles[3]!.name)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "11 more" }));
    expect(screen.getByText(roles[13]!.name)).toBeInTheDocument();
  });

  it("opens the conversation with them at the side on Message, and closes", async () => {
    state.dm.mockImplementation(
      (_body: unknown, { onSuccess }: { onSuccess: (d: unknown) => void }) =>
        onSuccess({ id: "dm-1" }),
    );
    const onClose = vi.fn();
    open({}, { onClose });
    await userEvent.click(screen.getByRole("button", { name: "Message" }));
    expect(state.dm).toHaveBeenCalledWith(
      { member_id: COLE.user_id },
      expect.anything(),
    );
    expect(onClose).toHaveBeenCalled();
    expect(spotOf(screen.getByText(/^At .*dm-1/))).toBe("side");
    expect(spotOf(screen.getByRole("heading", { name: "Cole Hartman" }))).toBe(
      "middle",
    );
  });

  it("offers no Message for someone you blocked, or on your own page", () => {
    state.blockIds = new Set([COLE.user_id]);
    open();
    expect(screen.queryByRole("button", { name: "Message" })).toBeNull();
    cleanup();
    state.blockIds = new Set();
    open({ viewerId: COLE.user_id });
    expect(screen.queryByRole("button", { name: "Message" })).toBeNull();
  });

  it("leads an alumnus with where they are now, with no points", () => {
    state.member = {
      ...COLE,
      is_alumni: true,
      current_company: "Halden Partners",
      current_city: "Chicago",
    };
    open({
      includes: () => false,
      rowFor: () => ({
        member: state.member,
        name: "Cole Hartman",
        line: "Class of 2027 · Chicago",
        lineReady: true,
      }),
    });
    const facts = screen.getAllByRole("listitem");
    expect(facts[0]).toHaveTextContent("Works atHalden Partners");
    expect(
      screen.getByRole("button", { name: "Copy email" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Email" })).toBeNull();
    expect(screen.queryByText(/3rd of 47/)).toBeNull();
  });

  it("shows an officer a member who holds an office but no base role, as R8Exec draws it", () => {
    const roles = [
      { id: "rec", name: "Recruitment Chair" },
      { id: "act", name: "Actives", system_key: "MEMBER" },
      { id: "new", name: "New Member", system_key: "NEW_MEMBER" },
    ];
    state.member = { ...COLE, role_ids: ["rec"] };
    open({
      roles,
      heldRolesOf: (ids: string[]) => roles.filter((r) => ids.includes(r.id)),
      can: { invite: true, giveRole: true, seesPhoneReach: false },
    });
    expect(screen.getByText("No base role")).toBeInTheDocument();
    // Their office is still among their roles.
    expect(screen.getByText("Recruitment Chair")).toBeInTheDocument();
  });

  it("gives a member no officer actions: Message and Copy, then Block (#7898 row 6)", async () => {
    open();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Cole Hartman" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Message", "Copy phone number", "Block Cole Hartman"]);
    expect(screen.getAllByRole("separator")).toHaveLength(1);
  });

  it('orders an exec\'s "..." as the shared model does, with Adjust in it and not on the page', async () => {
    state.permissions = ["points:view_all", "points:adjust", "roles:manage"];
    state.member = {
      ...COLE,
      viewer_can_edit_profile: true,
      viewer_can_remove: true,
      viewer_can_timeout: true,
      viewer_can_mute: true,
    };
    const roles = [{ id: "rec", name: "Recruitment Chair" }];
    open({
      can: { invite: true, giveRole: true, seesPhoneReach: false },
      givableRolesFor: () => roles,
    });
    expect(screen.queryByRole("button", { name: /^Adjust/ })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Cole Hartman" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual([
      "Roles",
      "Adjust points",
      "Edit name and year",
      "Time out",
      "Mute in all channels",
      "Block Cole Hartman",
      "Remove from Northfield",
    ]);
  });

  it("gives a committee chair who holds only roles:manage Roles, then Block", async () => {
    open({
      can: { invite: false, giveRole: true, seesPhoneReach: false },
      givableRolesFor: () => [{ id: "rec", name: "Role rec" }],
    });
    await userEvent.click(
      screen.getByRole("button", { name: "More for Cole Hartman" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Roles", "Block Cole Hartman"]);
  });

  it("Roles gives and takes, one press each, and locks what the viewer can't change", async () => {
    const roles = [
      { id: "rec", name: "Recruitment Chair" },
      { id: "soc", name: "Social Chair" },
      { id: "pres", name: "President" },
    ];
    state.member = { ...COLE, role_ids: ["rec", "pres"] };
    open({
      roles,
      heldRolesOf: (ids: string[]) => roles.filter((r) => ids.includes(r.id)),
      can: { invite: false, giveRole: true, seesPhoneReach: false },
      givableRolesFor: () => roles.slice(0, 2),
      takeableRolesFor: () => roles.slice(0, 2),
    });
    state.give.mockResolvedValue([
      { member_id: "m-cole", outcome: "given", message: "Given" },
    ]);
    await userEvent.click(
      screen.getByRole("button", { name: "More for Cole Hartman" }),
    );
    await userEvent.click(screen.getByRole("menuitem", { name: "Roles" }));
    const dialog = screen.getByRole("dialog", { name: "Roles" });
    expect(
      within(dialog).getByRole("checkbox", { name: "Recruitment Chair" }),
    ).toBeChecked();
    expect(
      within(dialog).getByRole("checkbox", { name: "Social Chair" }),
    ).not.toBeChecked();
    // Held but out of reach: a lock with its word, no box.
    expect(
      within(dialog).queryByRole("checkbox", { name: "President" }),
    ).toBeNull();
    expect(
      within(dialog).getByRole("button", {
        name: "Your rank or higher",
      }),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("checkbox", { name: "Social Chair" }),
    );
    // A give adds the one role on the server, never a whole list.
    expect(state.give).toHaveBeenCalledWith({
      role_id: "soc",
      member_ids: ["m-cole"],
    });
    expect(state.setRoles).not.toHaveBeenCalled();
    // A take reads them again and sends that list less the role, so "cab"
    // (given elsewhere, not in the pane's copy) is kept.
    state.get.mockResolvedValue({
      data: { role_ids: ["rec", "pres", "soc", "cab"] },
      error: undefined,
    });
    await userEvent.click(
      within(dialog).getByRole("checkbox", { name: "Recruitment Chair" }),
    );
    expect(state.get).toHaveBeenCalledWith("/v1/members/by-user/{userId}", {
      params: { path: { userId: COLE.user_id } },
    });
    expect(state.setRoles).toHaveBeenLastCalledWith({
      id: "m-cole",
      role_ids: ["pres", "soc", "cab"],
    });
    await userEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog", { name: "Roles" })).toBeNull();
  });

  it("opens Roles from Add role beside No base role", async () => {
    const roles = [
      { id: "rec", name: "Recruitment Chair" },
      { id: "act", name: "Actives", system_key: "MEMBER" },
    ];
    state.member = { ...COLE, role_ids: ["rec"] };
    open({
      roles,
      heldRolesOf: (ids: string[]) => roles.filter((r) => ids.includes(r.id)),
      can: { invite: true, giveRole: true, seesPhoneReach: false },
      givableRolesFor: () => roles,
    });
    await userEvent.click(screen.getByRole("button", { name: "Add role" }));
    expect(screen.getByRole("dialog", { name: "Roles" })).toBeInTheDocument();
  });

  it('restores extension requests from "..." for whoever manages tasks', async () => {
    state.permissions = ["tasks:manage"];
    state.blockedFromExtensions = [{ user_id: COLE.user_id }];
    state.restore.mockImplementation(
      (_id: string, { onSuccess }: { onSuccess: () => void }) => onSuccess(),
    );
    open();
    // Blocked from asking: a fact on the card.
    expect(screen.getByText("Extensions blocked")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Cole Hartman" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Restore extension requests" }),
    );
    expect(state.restore).toHaveBeenCalledWith(COLE.user_id, expect.anything());
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Extension requests restored",
      }),
    );
  });

  it("offers no Restore extension requests, and reads no blocked list, to a viewer without tasks:manage", async () => {
    state.blockedFromExtensions = [{ user_id: COLE.user_id }];
    open();
    // The blocked list isn't read, so the card doesn't say it either.
    expect(state.blockedRead).toHaveBeenCalled();
    expect(state.blockedRead).not.toHaveBeenCalledWith(true);
    expect(screen.queryByText("Extensions blocked")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Cole Hartman" }),
    );
    expect(
      screen.queryByRole("menuitem", { name: "Restore extension requests" }),
    ).toBeNull();
  });

  it("offers no Restore extension requests in a chapter with tasks off", async () => {
    state.permissions = ["tasks:manage"];
    state.tasksModule = false;
    state.blockedFromExtensions = [{ user_id: COLE.user_id }];
    open();
    expect(state.blockedRead).not.toHaveBeenCalledWith(true);
    await userEvent.click(
      screen.getByRole("button", { name: "More for Cole Hartman" }),
    );
    expect(
      screen.queryByRole("menuitem", { name: "Restore extension requests" }),
    ).toBeNull();
  });

  it('offers nothing behind "..." on your own page', () => {
    open({ viewerId: COLE.user_id });
    expect(
      screen.queryByRole("button", { name: "More for Cole Hartman" }),
    ).toBeNull();
  });

  it("gives an officer only what the read says they may do, Remove last, and asks before removing", async () => {
    state.member = {
      ...COLE,
      viewer_can_edit_profile: true,
      viewer_can_remove: true,
    };
    const onClose = vi.fn();
    open({}, { onClose });
    await userEvent.click(
      screen.getByRole("button", { name: "More for Cole Hartman" }),
    );
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Edit name and year",
      "Block Cole Hartman",
      "Remove from Northfield",
    ]);
    await userEvent.click(items[2]!);
    const dialog = screen.getByRole("dialog", {
      name: "Remove Cole Hartman from Northfield?",
    });
    state.remove.mockImplementation(
      (_id: string, { onSuccess }: { onSuccess: () => void }) => onSuccess(),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove" }),
    );
    expect(state.remove).toHaveBeenCalledWith("m-cole", expect.anything());
    expect(onClose).toHaveBeenCalled();
  });

  it("lets an officer who is on beta put a member on beta, and take them off", async () => {
    state.member = { ...COLE, viewer_can_edit_profile: true };
    state.myRing = "beta";
    state.memberRing = "stable";
    state.setRing.mockImplementation(
      (_ask: unknown, { onSuccess }: { onSuccess: () => void }) => onSuccess(),
    );
    open();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Cole Hartman" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Put on beta" }),
    );
    expect(state.setRing).toHaveBeenCalledWith(
      { id: "m-cole", ring: "beta" },
      expect.anything(),
    );
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Cole Hartman is on beta" }),
    );
  });

  it("says a ring that could not change as a failure (#8544)", async () => {
    state.member = { ...COLE, viewer_can_edit_profile: true };
    state.myRing = "beta";
    state.memberRing = "beta";
    state.setRing.mockImplementation(
      (_ask: unknown, { onError }: { onError: (error: unknown) => void }) =>
        onError(new Error("offline")),
    );
    open();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Cole Hartman" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Take off beta" }),
    );
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringMatching(/^Couldn't take Cole Hartman off beta/),
        tone: "error",
      }),
    );
  });

  it("never mentions beta to an officer on the released app, or about a member out of reach", async () => {
    for (const [myRing, editable] of [
      ["stable", true],
      ["beta", false],
    ] as const) {
      state.member = { ...COLE, viewer_can_edit_profile: editable };
      state.myRing = myRing;
      state.memberRing = "beta";
      const { unmount } = open();
      await userEvent.click(
        screen.getByRole("button", { name: "More for Cole Hartman" }),
      );
      expect(screen.queryByRole("menuitem", { name: /beta/ })).toBeNull();
      unmount();
    }
  });

  it("saves a corrected name and year", async () => {
    state.member = { ...COLE, viewer_can_edit_profile: true };
    open();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Cole Hartman" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Edit name and year" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Edit name and year" });
    const year = within(dialog).getByRole("textbox", {
      name: "Graduating year",
    });
    await userEvent.clear(year);
    await userEvent.type(year, "2028");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(state.correct).toHaveBeenCalledWith(
      // Only what changed goes (`correctionPatch`).
      { id: "m-cole", graduation_year: 2028 },
      expect.anything(),
    );
  });

  it("starts Edit name and year again from what is saved after a Cancel", async () => {
    state.member = { ...COLE, viewer_can_edit_profile: true };
    open();
    const openEdit = async () => {
      await userEvent.click(
        screen.getByRole("button", { name: "More for Cole Hartman" }),
      );
      await userEvent.click(
        screen.getByRole("menuitem", { name: "Edit name and year" }),
      );
      return screen.getByRole("dialog", { name: "Edit name and year" });
    };
    let dialog = await openEdit();
    const name = within(dialog).getByRole("textbox", { name: "Name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Jon");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancel" }),
    );
    dialog = await openEdit();
    expect(within(dialog).getByRole("textbox", { name: "Name" })).toHaveValue(
      "Cole Hartman",
    );
  });

  it("says a member who left is gone", () => {
    state.member = undefined;
    state.memberError = true;
    open({}, { userId: "gone" });
    expect(
      screen.getByText("This member isn't in the chapter anymore."),
    ).toBeInTheDocument();
  });

  describe("moderation (#7529)", () => {
    const moderator = (extra: Record<string, unknown> = {}) => {
      state.member = {
        ...COLE,
        viewer_can_timeout: true,
        viewer_can_mute: true,
        viewer_can_remove: true,
        ...extra,
      };
    };
    const menu = async () => {
      await userEvent.click(
        screen.getByRole("button", { name: "More for Cole Hartman" }),
      );
      return screen.getAllByRole("menuitem").map((item) => item.textContent);
    };

    it("offers Time out, Mute in all channels and Block before Remove", async () => {
      moderator();
      open();
      expect(await menu()).toEqual([
        "Time out",
        "Mute in all channels",
        "Block Cole Hartman",
        "Remove from Northfield",
      ]);
    });

    it("shows a running timeout and each mute, and offers Lift and Unmute for them", async () => {
      moderator({
        chat_timeout_until: new Date(Date.now() + 3_600_000).toISOString(),
        chat_mutes: [
          { channel_id: "ch-gen", reason: null },
          { channel_id: null, reason: null },
        ],
      });
      state.blockIds = new Set([COLE.user_id]);
      open();
      // A timeout is their status, and each mute a fact.
      expect(screen.getByText("Timed out, 1 hour left")).toBeInTheDocument();
      const facts = screen.getByRole("list", { name: "Cole Hartman" });
      expect(facts).toHaveTextContent("Muted in all channels");
      expect(facts).toHaveTextContent("Muted in #general");
      // Muted everywhere already: no Mute in all channels. Blocked: Unblock.
      expect(await menu()).toEqual([
        "Lift timeout",
        "Unmute in all channels",
        "Unmute in #general",
        "Unblock Cole Hartman",
        "Remove from Northfield",
      ]);
    });

    it("asks before lifting a timeout, then says it's lifted", async () => {
      moderator({
        chat_timeout_until: new Date(Date.now() + 3_600_000).toISOString(),
      });
      state.lift.mockResolvedValue({});
      open();
      await menu();
      await userEvent.click(
        screen.getByRole("menuitem", { name: "Lift timeout" }),
      );
      const dialog = screen.getByRole("dialog", {
        name: "Lift Cole Hartman's timeout?",
      });
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Lift timeout" }),
      );
      expect(state.lift).toHaveBeenCalledWith({ memberId: "m-cole" });
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Cole Hartman's timeout is lifted",
        }),
      );
    });

    it("mutes in all channels with no channel to pick", async () => {
      moderator();
      state.mute.mockResolvedValue({});
      open();
      await menu();
      await userEvent.click(
        screen.getByRole("menuitem", { name: "Mute in all channels" }),
      );
      const dialog = screen.getByRole("dialog", {
        name: "Mute Cole Hartman in all channels",
      });
      expect(within(dialog).queryByText("Where")).toBeNull();
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Mute" }),
      );
      expect(state.mute).toHaveBeenCalledWith({
        memberId: "m-cole",
        channelId: null,
      });
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Cole Hartman is muted in all channels",
        }),
      );
    });

    it("asks before unmuting in one channel", async () => {
      moderator({ chat_mutes: [{ channel_id: "ch-gen", reason: null }] });
      state.unmute.mockResolvedValue({});
      open();
      await menu();
      await userEvent.click(
        screen.getByRole("menuitem", { name: "Unmute in #general" }),
      );
      const dialog = screen.getByRole("dialog", {
        name: "Unmute Cole Hartman in #general?",
      });
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Unmute in #general" }),
      );
      expect(state.unmute).toHaveBeenCalledWith({
        memberId: "m-cole",
        channelId: "ch-gen",
      });
    });

    it("times out from the form chat uses", async () => {
      moderator();
      state.timeOut.mockResolvedValue({});
      open();
      await menu();
      await userEvent.click(screen.getByRole("menuitem", { name: "Time out" }));
      const dialog = screen.getByRole("dialog", {
        name: "Time out Cole Hartman",
      });
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Time out" }),
      );
      expect(state.timeOut).toHaveBeenCalledWith(
        expect.objectContaining({ memberId: "m-cole" }),
      );
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Cole Hartman is timed out",
        }),
      );
    });

    it("asks before blocking, and says it's done", async () => {
      state.block.mockImplementation(async (_id, on) => on?.onSuccess?.());
      open();
      await menu();
      await userEvent.click(
        screen.getByRole("menuitem", { name: "Block Cole Hartman" }),
      );
      const dialog = screen.getByRole("dialog", {
        name: "Block Cole Hartman?",
      });
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Block" }),
      );
      expect(state.block).toHaveBeenCalledWith(COLE.user_id, expect.anything());
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Cole Hartman is blocked",
        }),
      );
    });

    it("asks before unblocking, in today's words", async () => {
      state.blockIds = new Set([COLE.user_id]);
      state.unblock.mockResolvedValue({});
      open();
      await menu();
      await userEvent.click(
        screen.getByRole("menuitem", { name: "Unblock Cole Hartman" }),
      );
      const dialog = screen.getByRole("dialog", {
        name: "Unblock Cole Hartman?",
      });
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Unblock" }),
      );
      expect(state.unblock).toHaveBeenCalledWith(COLE.user_id);
      expect(state.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Cole Hartman is unblocked",
        }),
      );
    });

    it("offers no Time out or Mute where the read says no", async () => {
      moderator({ viewer_can_timeout: false, viewer_can_mute: false });
      open();
      expect(await menu()).toEqual([
        "Block Cole Hartman",
        "Remove from Northfield",
      ]);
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
        {
          id: "t2",
          amount: -5,
          category: "FINE",
          description: "Missed chapter",
          created_at: "2026-11-18T15:00:00Z",
        },
      ],
    };

    it("opens a ledger reader every line behind the number at the side from Points", async () => {
      state.permissions = ["points:view_all"];
      state.memberPoints = LEDGER;
      const onClose = vi.fn();
      open({}, { onClose });
      await userEvent.click(
        screen.getByRole("button", { name: /^Points: 212/ }),
      );
      expect(onClose).toHaveBeenCalled();
      const history = screen.getByRole("list", { name: "History" });
      expect(spotOf(history)).toBe("side");
      const rows = within(history).getAllByRole("listitem");
      expect(rows).toHaveLength(2);
      expect(rows[0]).toHaveTextContent("Ran the philanthropy table");
      expect(rows[0]).toHaveTextContent("+15");
      expect(rows[1]).toHaveTextContent("-5");
      // The page it opened over is beside it, so only its X closes it.
      expect(screen.queryByRole("button", { name: /^Back/ })).toBeNull();
      const pane = screen.getByRole("region", { name: "Cole Hartman" });
      await userEvent.click(
        within(pane).getByRole("button", { name: /^Close/ }),
      );
      await waitFor(() =>
        expect(screen.queryByRole("list", { name: "History" })).toBeNull(),
      );
      expect(
        screen.getByRole("button", { name: "Message" }),
      ).toBeInTheDocument();
    });

    it("opens what a line of theirs was for in the same pane, with an arrow back", async () => {
      state.permissions = ["points:view_all"];
      state.memberPoints = {
        balance: 20,
        transactions: [
          {
            id: "t3",
            amount: 20,
            category: "ATTENDANCE",
            description: "Chapter meeting",
            metadata: { event_id: "ev-1" },
            created_at: "2026-11-20T15:00:00Z",
          },
        ],
      };
      open();
      await userEvent.click(
        screen.getByRole("button", { name: /^Points: 212/ }),
      );
      await userEvent.click(screen.getByRole("link", { name: /Chapter/ }));
      expect(spotOf(screen.getByText(/^At .*ev-1/))).toBe("side");
    });

    it("closes for a member with no points to read, and says nothing", async () => {
      state.permissions = ["points:view_all"];
      state.memberPoints = LEDGER;
      open({ includes: (area: string) => area !== "points" });
      act(() =>
        moveTo(memberPointsAddress(COLE.user_id), { key: null, mode: "push" }),
      );
      await waitFor(() => expect(shown().address).toBe("/chat"));
      expect(state.toast).not.toHaveBeenCalled();
    });

    it("closes on an old link to someone who left, and says so", async () => {
      state.permissions = ["points:view_all"];
      open({ rowFor: () => null });
      act(() =>
        moveTo(memberPointsAddress(COLE.user_id), { key: null, mode: "push" }),
      );
      await waitFor(() => expect(shown().address).toBe("/chat"));
      expect(state.toast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          line: "This member isn't in the chapter anymore.",
        }),
      );
    });

    it("opens the history when the leaderboard can't be read (#8216)", async () => {
      state.standingsFailed = true;
      state.memberPoints = LEDGER;
      const { unmount } = open();
      expect(
        screen.queryByRole("button", { name: "Points: History" }),
      ).toBeNull();
      unmount();
      state.permissions = ["points:view_all"];
      open();
      await userEvent.click(
        screen.getByRole("button", { name: "Points: History" }),
      );
      expect(
        screen.getByText("Ran the philanthropy table"),
      ).toBeInTheDocument();
    });

    it("shows a member no one's ledger, only the place every member sees", () => {
      state.memberPoints = LEDGER;
      open();
      // The number is no button: there is nothing behind it for them.
      expect(screen.queryByRole("button", { name: /^Points: 212/ })).toBeNull();
      expect(
        screen.getByText("3rd of 47", { exact: false }),
      ).toBeInTheDocument();
    });

    it("shows none of it on a member points leave out, who is no alumnus", async () => {
      state.permissions = ["points:view_all", "points:adjust"];
      state.memberPoints = LEDGER;
      open({ includes: (area: string) => area !== "points" });
      expect(screen.getByText("Role rec")).toBeInTheDocument();
      expect(screen.queryByText(/212/)).toBeNull();
      expect(screen.queryByText("Points")).toBeNull();
      await userEvent.click(
        screen.getByRole("button", { name: "More for Cole Hartman" }),
      );
      expect(
        screen.queryByRole("menuitem", { name: "Adjust points" }),
      ).toBeNull();
    });

    it('opens Adjust on them from "..." for an officer who may adjust', async () => {
      state.permissions = ["points:view_all", "points:adjust"];
      state.memberPoints = LEDGER;
      open();
      // Adjust is no button on the card.
      expect(screen.queryByRole("button", { name: /^Adjust/ })).toBeNull();
      await userEvent.click(
        screen.getByRole("button", { name: "More for Cole Hartman" }),
      );
      await userEvent.click(
        screen.getByRole("menuitem", { name: "Adjust points" }),
      );
      // Named in its title, as from today's card: no one to pick.
      const dialog = screen.getByRole("dialog", {
        name: "Adjust Cole Hartman's points",
      });
      expect(within(dialog).queryByText("Member")).toBeNull();
    });
  });
});

describe("MemberCard's name card", () => {
  const titled = {
    titleOf: () => "Role rec",
    heldRolesOf: (ids: string[]) =>
      ["rec", "cab", "act", "a", "b", "c"]
        .filter((id) => ids.includes(id))
        .map((id) => ({
          id,
          name: `Role ${id}`,
          color: id === "rec" ? "#E5484D" : null,
        })),
  };

  it("leads with their name, and says the nickname they go by under it", () => {
    state.member = { ...COLE, nickname: "Hart" };
    open(titled);
    expect(
      screen.getByRole("heading", { name: "Cole Hartman" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Goes by Hart, 2027")).toBeInTheDocument();
  });

  it("shows three roles, highest first, each with its color's dot, then the fold", () => {
    open(titled);
    expect(screen.getByText("Role rec").previousElementSibling).toHaveAttribute(
      "style",
      expect.stringContaining("background-color"),
    );
    expect(screen.getByText("Role cab")).toBeInTheDocument();
    expect(screen.getByText("Role act")).toBeInTheDocument();
    expect(screen.queryByText("Role a")).toBeNull();
    expect(screen.getByRole("button", { name: "3 more" })).toBeInTheDocument();
  });

  it("leaves out the fraternal order, which the Directory sorts by", () => {
    open(titled);
    const facts = screen.getByRole("list", { name: "Cole Hartman" });
    expect(facts).toHaveTextContent("Pledge classFall 2024");
    expect(facts).not.toHaveTextContent("Bond number");
  });

  it("has no full profile to open, and closes with its X", async () => {
    const onClose = vi.fn();
    open(titled, { onClose });
    expect(screen.queryByText("Open full profile")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });
});
