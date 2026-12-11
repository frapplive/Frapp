import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FrappClientProvider } from "@repo/hooks";
import { MemberPane } from "./member-pane";

/**
 * A member opened beside the Directory (#6454, 3D3; R8Member, R8Exec,
 * R15Directory): it reads like a contact, an alumnus leads with where they
 * are now, the officer's "..." holds only what they may do, and Remove asks
 * first.
 */

const state = vi.hoisted(() => ({
  member: undefined as Record<string, unknown> | undefined,
  memberError: false,
  push: vi.fn(),
  dm: vi.fn(),
  remove: vi.fn(),
  correct: vi.fn(),
  give: vi.fn(),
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
  adjust: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMemberDisplayNames: () => ({
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
  // The moderation forms' writes (#7529), as chat's forms read them.
  useMemberByUserId: () => ({ data: state.member, isError: state.memberError }),
  useTimeOutMember: () => ({ mutateAsync: state.timeOut, isPending: false }),
  useLiftChatTimeout: () => ({ mutateAsync: state.lift, isPending: false }),
  useMuteMember: () => ({ mutateAsync: state.mute, isPending: false }),
  useUnmuteMember: () => ({ mutateAsync: state.unmute, isPending: false }),
  useBlockMember: () => ({ mutate: state.block, isPending: false }),
  useUnblockMember: () => ({ mutateAsync: state.unblock, isPending: false }),
}));
vi.mock("../ui/toast", () => ({ toast: state.toast }));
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
  useMemberPoints: (_id: string, _window: string, options: { enabled: boolean }) => ({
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
  }),
  useCorrectMemberProfile: () => ({ mutate: state.correct, isPending: false }),
  useGiveRole: () => ({ mutate: state.give, isPending: false }),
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
    figure: (total: number) => `${total}`,
    isLoading: false,
    isError: false,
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
};

function dir(overrides: Record<string, unknown> = {}) {
  const roles = ["rec", "cab", "act", "a", "b", "c"].map((id) => ({
    id,
    name: `Role ${id}`,
  }));
  return {
    viewerId: "22222222-2222-4222-8222-222222222222",
    chapterName: "Northfield",
    classWord: "Pledge class",
    classNameOf: (id: string | null) => (id === "c1" ? "Fall 2024" : null),
    placeOf: () => 7,
    counts: { actives: 47, alumni: 212, invited: 0 },
    can: { invite: false, giveRole: false, seesPhoneReach: false },
    modules: { points: true, service: false },
    roles,
    givableRoles: [],
    givableRolesFor: () => [],
    invited: { status: "ready", waiting: [], recent: [] },
    reachOf: () => undefined,
    titleOf: () => "Recruitment Chair",
    heldRolesOf: (ids: string[]) => roles.filter((r) => ids.includes(r.id)),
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

function withClient(node: ReactNode) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <FrappClientProvider client={{} as never}>{node}</FrappClientProvider>
    </QueryClientProvider>
  );
}

function open(overrides: Record<string, unknown> = {}, props = {}) {
  return render(
    withClient(
      <MemberPane
        userId={COLE.user_id}
        dir={dir(overrides)}
        gone={false}
        onClose={vi.fn()}
        {...props}
      />,
    ),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  state.member = { ...COLE };
  state.memberError = false;
  state.blockIds = new Set();
  state.permissions = [];
  state.memberPoints = undefined;
});
afterEach(cleanup);

describe("MemberPane", () => {
  it("reads like a contact: Message, Call and Text, facts, roles, points", () => {
    open();
    expect(
      screen.getByRole("heading", { level: 2, name: "Cole Hartman" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Recruitment Chair")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Message" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Call" })).toHaveAttribute(
      "href",
      "tel:+15185550142",
    );
    expect(screen.getByRole("link", { name: "Text" })).toHaveAttribute(
      "href",
      "sms:+15185550142",
    );
    expect(screen.getByText("Fall 2024, number 7")).toBeInTheDocument();
    expect(screen.getByText("March 4")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Copy email" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Copy phone number" }),
    ).toBeInTheDocument();
    // Three roles, then the rest behind "3 more".
    expect(screen.getByText("Role rec")).toBeInTheDocument();
    expect(screen.queryByText("Role a")).toBeNull();
    expect(screen.getByRole("button", { name: "3 more" })).toBeInTheDocument();
    expect(screen.getByText("212 · 3rd of 47")).toBeInTheDocument();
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

  it("opens the conversation with them on Message", async () => {
    state.dm.mockImplementation(
      (_body: unknown, { onSuccess }: { onSuccess: (d: unknown) => void }) =>
        onSuccess({ id: "dm-1" }),
    );
    open();
    await userEvent.click(screen.getByRole("button", { name: "Message" }));
    expect(state.dm).toHaveBeenCalledWith(
      { member_id: COLE.user_id },
      expect.anything(),
    );
    expect(state.push).toHaveBeenCalledWith(expect.stringContaining("dm-1"));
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

  it("leads an alumnus with where they are now, with Email and no points", () => {
    state.member = {
      ...COLE,
      is_alumni: true,
      current_company: "Halden Partners",
      current_city: "Chicago",
    };
    open({
      rowFor: () => ({
        member: state.member,
        name: "Cole Hartman",
        line: "Class of 2027 · Chicago",
        lineReady: true,
      }),
    });
    const facts = screen.getAllByRole("listitem");
    expect(facts[0]).toHaveTextContent("Works atHalden Partners");
    expect(screen.getByRole("link", { name: "Email" })).toHaveAttribute(
      "href",
      "mailto:cole.hartman@example.edu",
    );
    expect(screen.queryByRole("link", { name: "Call" })).toBeNull();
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
    expect(screen.getByText("No base role yet")).toBeInTheDocument();
  });

  it("gives a member no officer actions: only Block", async () => {
    open();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Cole Hartman" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Block Cole Hartman"]);
  });

  it("offers nothing behind \"...\" on your own page", () => {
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
    render(
      withClient(
        <MemberPane userId="gone" dir={dir()} gone onClose={vi.fn()} />,
      ),
    );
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
        chat_timeout_reason: "Spam",
        chat_mutes: [
          { channel_id: "ch-gen", reason: "Off topic" },
          { channel_id: null, reason: null },
        ],
      });
      state.blockIds = new Set([COLE.user_id]);
      open();
      expect(screen.getByText(/^Timed out until .* · Spam$/)).toBeInTheDocument();
      expect(screen.getByText("Muted in all channels")).toBeInTheDocument();
      expect(
        screen.getByText("Muted in #general · Off topic"),
      ).toBeInTheDocument();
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
      expect(state.toast).toHaveBeenCalledWith({
        line: "Cole Hartman's timeout is lifted",
      });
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
      await userEvent.click(within(dialog).getByRole("button", { name: "Mute" }));
      expect(state.mute).toHaveBeenCalledWith({
        memberId: "m-cole",
        channelId: null,
        reason: "",
      });
      expect(state.toast).toHaveBeenCalledWith({
        line: "Cole Hartman is muted in all channels",
      });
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
      expect(state.toast).toHaveBeenCalledWith({
        line: "Cole Hartman is timed out",
      });
    });

    it("asks before blocking, and says it's done", async () => {
      state.block.mockImplementation(
        (_id: string, { onSuccess }: { onSuccess: () => void }) => onSuccess(),
      );
      open();
      await menu();
      await userEvent.click(
        screen.getByRole("menuitem", { name: "Block Cole Hartman" }),
      );
      const dialog = screen.getByRole("dialog", { name: "Block Cole Hartman?" });
      await userEvent.click(within(dialog).getByRole("button", { name: "Block" }));
      expect(state.block).toHaveBeenCalledWith(
        COLE.user_id,
        expect.anything(),
      );
      expect(state.toast).toHaveBeenCalledWith({
        line: "Cole Hartman is blocked",
      });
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
      expect(state.toast).toHaveBeenCalledWith({
        line: "Cole Hartman is unblocked",
      });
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

    it("shows a ledger reader every line behind the number, newest first", () => {
      state.permissions = ["points:view_all"];
      state.memberPoints = LEDGER;
      open();
      const history = screen.getByRole("list", { name: "History" });
      const rows = within(history).getAllByRole("listitem");
      expect(rows).toHaveLength(2);
      expect(rows[0]).toHaveTextContent("Ran the philanthropy table");
      expect(rows[0]).toHaveTextContent("+15");
      expect(rows[1]).toHaveTextContent("-5");
      // Reading only: no Adjust without points:adjust.
      expect(screen.queryByRole("button", { name: /^Adjust/ })).toBeNull();
    });

    it("shows a member no one's ledger, only the place every member sees", () => {
      state.memberPoints = LEDGER;
      open();
      expect(screen.queryByRole("list", { name: "History" })).toBeNull();
      expect(screen.getByText("212 · 3rd of 47")).toBeInTheDocument();
    });

    it("opens Adjust on them for an officer who may adjust", async () => {
      state.permissions = ["points:view_all", "points:adjust"];
      state.memberPoints = LEDGER;
      open();
      await userEvent.click(screen.getByRole("button", { name: /^Adjust/ }));
      // Named in its title, as from today's card: no one to pick.
      const dialog = screen.getByRole("dialog", {
        name: "Adjust Cole Hartman's points",
      });
      expect(within(dialog).queryByText("Member")).toBeNull();
    });
  });
});
