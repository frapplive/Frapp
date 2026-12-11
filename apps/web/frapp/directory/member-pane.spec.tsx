import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
}));
// The page's Message reads these at their own paths (`useMemberMessage`).
vi.mock("@repo/hooks/use-chat-safety", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-chat-safety")>()),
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

function open(overrides: Record<string, unknown> = {}, props = {}) {
  return render(
    <MemberPane
      userId={COLE.user_id}
      dir={dir(overrides)}
      gone={false}
      onClose={vi.fn()}
      {...props}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  state.member = { ...COLE };
  state.memberError = false;
  state.blockIds = new Set();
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

  it("gives a member no officer menu", () => {
    open();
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
      "Remove from Northfield",
    ]);
    await userEvent.click(items[1]!);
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
    render(<MemberPane userId="gone" dir={dir()} gone onClose={vi.fn()} />);
    expect(
      screen.getByText("This member isn't in the chapter anymore."),
    ).toBeInTheDocument();
  });
});
