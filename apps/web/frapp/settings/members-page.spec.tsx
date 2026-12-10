import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  offline: false,
  config: {
    members_can_change_name: false,
    default_invite_role_id: null as string | null,
  } as Record<string, unknown> | undefined,
  configFailed: false,
  refetchConfig: vi.fn(),
  patch: vi.fn(),
  pendingKeys: new Set<string>(),
  invitedWaiting: 4,
  invitedLoaded: true,
  joinOn: true as boolean | null,
  joinLinks: [] as {
    id: string;
    role: string;
    token: string;
    status: string;
    expires_at: string;
  }[],
  turn: vi.fn(),
  fields: [] as Record<string, unknown>[] | undefined,
  fieldsFailed: false,
  moveField: vi.fn(),
  updateField: vi.fn(),
  createField: vi.fn(),
  deleteField: vi.fn(),
  classes: [] as { id: string; name: string }[] | undefined,
  moveClass: vi.fn(),
  members: [] as Record<string, unknown>[] | undefined,
  assign: vi.fn(),
  createClass: vi.fn(),
  deleteClass: vi.fn(),
  renameClass: vi.fn(),
  roles: [
    { id: "r-new", name: "New Member" },
    { id: "r-alum", name: "Alumni" },
  ],
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("../ui/toast", () => ({ toast }));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  const mutation = (fn: ReturnType<typeof vi.fn>) => ({
    mutateAsync: fn,
    isPending: false,
  });
  return {
    ...actual,
    useOrgConfig: () => ({
      data: state.configFailed ? undefined : state.config,
      isError: state.configFailed,
      error: { status: 500 },
      refetch: state.refetchConfig,
    }),
    usePatchOrgConfig: () => mutation(state.patch),
    usePendingConfigKeys: () => state.pendingKeys,
    useInvitedList: () => ({
      data: state.invitedLoaded
        ? {
            waiting: Array.from({ length: state.invitedWaiting }, (_, i) => ({
              id: `i${i}`,
            })),
            recent: [],
          }
        : undefined,
    }),
    useJoinLink: () => ({
      read: { isError: false, refetch: vi.fn() },
      links: state.joinLinks,
      on: state.joinOn,
      canMake: true,
      pending: false,
      turn: state.turn,
    }),
    useInviteRoleChoices: () => ({ choices: [], defaultRole: undefined }),
    useDefaultInviteRole: (configuredId: string | null) => ({
      options: state.roles,
      selectedId: configuredId,
      dangling: false,
      loading: false,
      failed: false,
    }),
    useCustomFields: () => ({ data: state.fields }),
    useMemberFieldOrder: () => ({
      read: {
        data: state.fields,
        isError: state.fieldsFailed,
        error: new Error("nope"),
        refetch: vi.fn(),
      },
      fields: state.fields ?? [],
      saving: false,
      move: state.moveField,
    }),
    useUpdateCustomField: () => mutation(state.updateField),
    useCreateCustomField: () => mutation(state.createField),
    useDeleteCustomField: () => mutation(state.deleteField),
    useClassWords: () => ({
      classTerm: "Pledge class",
      orderTerm: "Fraternal order",
    }),
    usePledgeClasses: () => ({ data: state.classes }),
    usePledgeClassOrder: () => ({
      read: { data: state.classes, isError: false, refetch: vi.fn() },
      classes: state.classes ?? [],
      saving: false,
      move: state.moveClass,
    }),
    useMembers: () => ({
      data: state.members,
      isError: false,
      refetch: vi.fn(),
    }),
    useAssignPledgeClasses: () => mutation(state.assign),
    useCreatePledgeClass: () => mutation(state.createClass),
    useDeletePledgeClass: () => mutation(state.deleteClass),
    useRenamePledgeClass: () => mutation(state.renameClass),
    useGroups: () => ({ data: [] }),
    useSetGroupMentionable: () => mutation(vi.fn()),
  };
});

import type { SettingsPagesContext } from "@repo/hooks";
import { MembersPage } from "./members-page";

const OFFICER = [
  "chapter-config:view",
  "chapter-config:manage",
  "members:invite",
  "members:view",
  "roles:manage",
];
const context = (permissions: string[] = OFFICER): SettingsPagesContext => ({
  permissions,
  platform: "web",
});

const field = (id: string, label: string, sort: number) => ({
  id,
  key: label.toLowerCase(),
  label,
  type: "text",
  required: false,
  sensitive: false,
  visibility: "chapter",
  sort,
  options: null,
});

const member = (
  id: string,
  name: string,
  pledge_class_id: string | null,
  order_number: number | null,
) => ({
  id,
  user_id: `u-${id}`,
  display_name: name,
  pledge_class_id,
  order_number,
});

/** The Invited row: its link and the count beside it. */
const invitedRow = () => {
  const link = screen.getByRole("link", { name: "Invited, not joined yet" });
  // The row is the nearest box that also holds its chevron.
  let row: HTMLElement = link;
  while (!row.querySelector("svg") && row.parentElement) {
    row = row.parentElement;
  }
  return row;
};

/** Settings › Chapter › Members and invites (3F6, #7448; R15Settings). */
describe("Members and invites", () => {
  beforeEach(() => {
    state.offline = false;
    state.config = {
      members_can_change_name: false,
      default_invite_role_id: null,
    };
    state.configFailed = false;
    state.pendingKeys = new Set();
    state.invitedWaiting = 4;
    state.invitedLoaded = true;
    state.joinOn = true;
    state.joinLinks = [];
    state.fields = [field("f1", "Hometown", 0), field("f2", "Shirt size", 1)];
    state.fieldsFailed = false;
    state.classes = [
      { id: "c1", name: "Spring 2026" },
      { id: "c2", name: "Fall 2026" },
    ];
    state.members = [
      member("m1", "Alex Rivera", "c2", 41),
      member("m2", "Jordan Lee", "c2", 42),
      member("m3", "Sam Ortiz", null, null),
    ];
    for (const fn of [
      state.patch,
      state.turn,
      state.moveField,
      state.updateField,
      state.createField,
      state.deleteField,
      state.moveClass,
      state.assign,
      state.createClass,
      state.deleteClass,
      state.renameClass,
      state.refetchConfig,
      toast,
    ]) {
      fn.mockReset();
      fn.mockResolvedValue(undefined);
    }
  });

  it("draws the board's two groups, in order, each row with its value", () => {
    render(<MembersPage context={context()} />);
    const text = document.body.textContent ?? "";
    const order = [
      "Invites",
      "Invited, not joined yet",
      "Join link",
      "Role for new invites",
      "Members",
      "Member fields",
      "Pledge class",
      "Members can change their own name",
    ].map((word) => text.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(
      screen.getByRole("link", { name: "Invited, not joined yet" }),
    ).toHaveAttribute("href", "/members?tab=invited");
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("On")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    // The newest class: the list is oldest first.
    expect(screen.getByText("Fall 2026")).toBeInTheDocument();
    expect(
      screen.getByRole("switch", { name: "Members can change their own name" }),
    ).toHaveAttribute("aria-checked", "false");
  });

  it("says an empty Invited list as 0 waiting", () => {
    state.invitedWaiting = 0;
    render(<MembersPage context={context()} />);
    expect(invitedRow().textContent).toBe("Invited, not joined yet0");
    expect(
      screen.getByRole("link", { name: "Invited, not joined yet" }),
    ).toHaveAttribute("href", "/members?tab=invited");
  });

  it("draws the Invited row with no count while its list loads or has failed", () => {
    state.invitedLoaded = false;
    render(<MembersPage context={context()} />);
    expect(
      screen.getByRole("link", { name: "Invited, not joined yet" }),
    ).toHaveAttribute("href", "/members?tab=invited");
    expect(invitedRow().textContent).toBe("Invited, not joined yet");
  });

  it("draws only the rows the viewer can change", () => {
    render(
      <MembersPage
        context={context(["chapter-config:view", "chapter-config:manage"])}
      />,
    );
    expect(screen.queryByText("Invited, not joined yet")).toBeNull();
    expect(screen.queryByText("Join link")).toBeNull();
    expect(screen.getByText("Role for new invites")).toBeInTheDocument();
    expect(screen.getByText("Member fields")).toBeInTheDocument();
    expect(screen.queryByText("Pledge class")).toBeNull();
  });

  it("saves the name switch at once, and says a failed save", async () => {
    state.patch.mockRejectedValueOnce(new Error("nope"));
    render(<MembersPage context={context()} />);
    await userEvent.click(
      screen.getByRole("switch", { name: "Members can change their own name" }),
    );
    expect(state.patch).toHaveBeenCalledWith({ members_can_change_name: true });
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        line: "Couldn't save that. Try again.",
      }),
    );
  });

  it("saves the role for new invites on the pick", async () => {
    render(<MembersPage context={context()} />);
    await userEvent.click(
      screen.getByRole("button", { name: /Role for new invites/ }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: /New Member/ }),
    );
    expect(state.patch).toHaveBeenCalledWith({
      default_invite_role_id: "r-new",
    });
  });

  it("holds the switches while offline", () => {
    state.offline = true;
    render(<MembersPage context={context()} />);
    expect(
      screen.getByRole("switch", { name: "Members can change their own name" }),
    ).toBeDisabled();
  });

  it("draws the config rows' shape while the config loads", () => {
    state.config = undefined;
    render(<MembersPage context={context()} />);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.getByText("Member fields")).toBeInTheDocument();
  });

  it("says a failed config read once, with Try again", async () => {
    state.configFailed = true;
    render(<MembersPage context={context()} />);
    expect(screen.getAllByText("Couldn't load these settings")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetchConfig).toHaveBeenCalled();
  });

  it("turns the join link off from its dialog", async () => {
    render(<MembersPage context={context()} />);
    await userEvent.click(screen.getByRole("button", { name: "Join link" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("switch", { name: "Join link" }),
    );
    expect(state.turn).toHaveBeenCalledWith(false);
  });

  it("says a join link that couldn't turn on", async () => {
    state.joinOn = false;
    state.turn.mockRejectedValueOnce(new Error("nope"));
    render(<MembersPage context={context()} />);
    await userEvent.click(screen.getByRole("button", { name: "Join link" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("switch", { name: "Join link" }),
    );
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith({
        line: "Couldn't turn the join link on",
      }),
    );
  });

  describe("Member fields", () => {
    it("opens from its row, and Back returns to the page", async () => {
      render(<MembersPage context={context()} />);
      await userEvent.click(
        screen.getByRole("button", { name: "Member fields" }),
      );
      expect(
        screen.getByRole("list", { name: "Member fields" }),
      ).toBeInTheDocument();
      await userEvent.click(
        screen.getByRole("button", { name: "Members and invites" }),
      );
      expect(screen.getByText("Invites")).toBeInTheDocument();
    });

    it("opens on its list from the address", () => {
      render(<MembersPage context={context()} view="fields" />);
      expect(
        screen.getByRole("button", { name: "Hometown" }),
      ).toBeInTheDocument();
      expect(screen.getAllByText("Text · Whole chapter")).toHaveLength(2);
    });

    it("says a list that didn't load, with Try again", () => {
      state.fields = undefined;
      state.fieldsFailed = true;
      render(<MembersPage context={context()} view="fields" />);
      expect(
        screen.getByText("Couldn't load member fields"),
      ).toBeInTheDocument();
    });

    it("says the view isn't theirs to a viewer who can't change it", () => {
      render(
        <MembersPage context={context(["members:invite"])} view="fields" />,
      );
      expect(
        screen.getByText("Your role can't change anything on this page."),
      ).toBeInTheDocument();
    });

    it("renames a field on Enter", async () => {
      render(<MembersPage context={context()} view="fields" item="f1" />);
      const name = screen.getByRole("textbox", { name: "Name" });
      await userEvent.clear(name);
      await userEvent.type(name, "Home town{Enter}");
      expect(state.updateField).toHaveBeenCalledWith({
        id: "f1",
        body: { label: "Home town" },
      });
    });

    it("renames once on Enter, not again on leaving, with a quiet check", async () => {
      render(<MembersPage context={context()} view="fields" item="f1" />);
      const name = screen.getByRole("textbox", { name: "Name" });
      await userEvent.clear(name);
      await userEvent.type(name, "Home town{Enter}");
      await userEvent.tab();
      expect(
        await screen.findByRole("img", { name: "Saved" }),
      ).toBeInTheDocument();
      expect(state.updateField).toHaveBeenCalledTimes(1);
    });

    it("puts the name back and says so when a rename fails", async () => {
      state.updateField.mockRejectedValue(new Error("nope"));
      render(<MembersPage context={context()} view="fields" item="f1" />);
      const name = screen.getByRole("textbox", { name: "Name" });
      await userEvent.clear(name);
      await userEvent.type(name, "Home town{Enter}");
      expect(
        await screen.findByText("Couldn't rename Hometown"),
      ).toBeInTheDocument();
      expect(name).toHaveValue("Hometown");
    });

    it("never sends a blank name", async () => {
      render(<MembersPage context={context()} view="fields" item="f1" />);
      const name = screen.getByRole("textbox", { name: "Name" });
      await userEvent.clear(name);
      await userEvent.tab();
      expect(state.updateField).not.toHaveBeenCalled();
      expect(name).toHaveValue("Hometown");
    });

    it("saves the longest answer once, and checks it before sending", async () => {
      render(<MembersPage context={context()} view="fields" item="f1" />);
      const longest = screen.getByRole("textbox", { name: "Longest answer" });
      await userEvent.type(longest, "0{Enter}");
      expect(
        await screen.findByText("Longest answer starts at 1"),
      ).toBeInTheDocument();
      expect(state.updateField).not.toHaveBeenCalled();
      await userEvent.clear(longest);
      await userEvent.type(longest, "40{Enter}");
      await userEvent.tab();
      expect(state.updateField).toHaveBeenCalledTimes(1);
      expect(state.updateField).toHaveBeenCalledWith({
        id: "f1",
        body: { options: expect.objectContaining({ max_length: 40 }) },
      });
    });

    it("opens the address's field only the first time", async () => {
      render(<MembersPage context={context()} view="fields" item="f1" />);
      expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue(
        "Hometown",
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Member fields" }),
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Members and invites" }),
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Member fields" }),
      );
      expect(
        screen.getByRole("list", { name: "Member fields" }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
    });

    it("saves a switch on the field at once", async () => {
      render(<MembersPage context={context()} view="fields" item="f1" />);
      await userEvent.click(screen.getByRole("switch", { name: "Required" }));
      expect(state.updateField).toHaveBeenCalledWith({
        id: "f1",
        body: { required: true },
      });
    });

    it("deletes a field only after asking", async () => {
      render(<MembersPage context={context()} view="fields" item="f2" />);
      await userEvent.click(
        screen.getByRole("button", { name: "More for Shirt size" }),
      );
      await userEvent.click(
        await screen.findByRole("menuitem", { name: /Delete field/ }),
      );
      expect(state.deleteField).not.toHaveBeenCalled();
      const dialog = await screen.findByRole("dialog");
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Delete field" }),
      );
      expect(state.deleteField).toHaveBeenCalledWith("f2");
    });

    it("holds Add field until the field has a name, then makes it", async () => {
      state.createField.mockResolvedValue({ id: "f3" });
      render(<MembersPage context={context()} view="fields" item="new" />);
      const add = screen.getByRole("button", { name: "Add field" });
      await userEvent.click(add);
      expect(state.createField).not.toHaveBeenCalled();
      await userEvent.type(
        screen.getByRole("textbox", { name: "Name" }),
        "Major",
      );
      await userEvent.click(add);
      expect(state.createField).toHaveBeenCalledWith(
        expect.objectContaining({ label: "Major", type: "text" }),
      );
    });
  });

  describe("Pledge class", () => {
    it("opens from its row with each class's count", async () => {
      render(<MembersPage context={context()} />);
      await userEvent.click(
        screen.getByRole("button", { name: "Pledge class" }),
      );
      expect(
        screen.getByRole("button", { name: "Spring 2026" }),
      ).toBeInTheDocument();
      expect(screen.getByText("2 members")).toBeInTheDocument();
      expect(screen.getByText("No members")).toBeInTheDocument();
    });

    it("adds a class from the list's last line", async () => {
      render(<MembersPage context={context()} view="classes" />);
      await userEvent.type(
        screen.getByRole("textbox", { name: "Add Pledge class" }),
        "Spring 2027{Enter}",
      );
      expect(state.createClass).toHaveBeenCalledWith("Spring 2027");
    });

    it("takes a member out of a class at once", async () => {
      render(<MembersPage context={context()} view="classes" item="c2" />);
      await userEvent.click(
        screen.getByRole("button", { name: "More for Alex Rivera" }),
      );
      await userEvent.click(
        await screen.findByRole("menuitem", {
          name: /Remove Alex Rivera from Fall 2026/,
        }),
      );
      expect(state.assign).toHaveBeenCalledWith([
        { member_id: "m1", pledge_class_id: null, order_number: 41 },
      ]);
    });

    it("adds a member as the class's newest, with the next number", async () => {
      render(<MembersPage context={context()} view="classes" item="c2" />);
      await userEvent.click(
        screen.getByRole("button", { name: /Add a member/ }),
      );
      await userEvent.click(
        await screen.findByRole("option", { name: /Sam Ortiz/ }),
      );
      expect(state.assign).toHaveBeenCalledWith([
        { member_id: "m3", pledge_class_id: "c2", order_number: 43 },
      ]);
    });

    it("renames a class once, and puts the name back when it fails", async () => {
      state.renameClass.mockRejectedValue(new Error("nope"));
      render(<MembersPage context={context()} view="classes" item="c2" />);
      const name = screen.getByRole("textbox", { name: "Name" });
      await userEvent.clear(name);
      await userEvent.type(name, "Autumn 2026{Enter}");
      await userEvent.tab();
      expect(state.renameClass).toHaveBeenCalledTimes(1);
      expect(state.renameClass).toHaveBeenCalledWith({
        id: "c2",
        name: "Autumn 2026",
      });
      expect(
        await screen.findByText("Couldn't rename Fall 2026"),
      ).toBeInTheDocument();
      expect(name).toHaveValue("Fall 2026");
    });

    it("opens the address's class only the first time", async () => {
      render(<MembersPage context={context()} view="classes" item="c2" />);
      expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue(
        "Fall 2026",
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Pledge class" }),
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Members and invites" }),
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Pledge class" }),
      );
      expect(
        screen.getByRole("button", { name: "Spring 2026" }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
    });

    it("says a class that is gone", () => {
      render(<MembersPage context={context()} view="classes" item="zz" />);
      expect(
        screen.getByText(/It isn't in the list any more/),
      ).toBeInTheDocument();
    });
  });
});
