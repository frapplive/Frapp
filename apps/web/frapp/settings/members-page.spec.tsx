import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inSettings } from "@/tests/in-settings";
import { goBack } from "@/tests/in-shell";
import {
  MEMBERS_OFFICER_PERMISSIONS,
  classMemberFixture,
  membersSeedFixture,
} from "@repo/hooks/members-settings-fixtures";

const state = vi.hoisted(() => ({
  /** What the Role for new invites row asked for: may it read who it can invite. */
  mayInvite: [] as boolean[],
  offline: false,
  config: {
    default_invite_role_id: null as string | null,
  } as Record<string, unknown> | undefined,
  configFailed: false,
  refetchConfig: vi.fn(),
  patch: vi.fn(),
  pendingKeys: new Set<string>(),
  invitedWaiting: 4,
  invitedLoaded: true,
  joinOn: true as boolean | null,
  joinFailed: false,
  refetchLinks: vi.fn(),
  joinLinks: [] as {
    id: string;
    role: string;
    extraRoles?: string[];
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
  members: [] as Record<string, unknown>[] | undefined,
  createClass: vi.fn(),
  setMentionable: vi.fn(),
  groups: [
    {
      id: "g2",
      kind: "pledge_class",
      pledge_class_id: "c2",
      member_ids: ["u-m1", "u-m2"],
      mentionable: true,
    },
  ] as Record<string, unknown>[],
  roles: [
    { id: "r-new", name: "New Member" },
    { id: "r-alum", name: "Alumni" },
  ],
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks/members-settings", async (importOriginal) => ({
  ...(await importOriginal<object>()),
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
}));
vi.mock("@repo/hooks/use-custom-fields", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(
    await import("@repo/hooks/members-settings-fixtures")
  ).memberFieldWriteMocks(state),
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChatOnly: () => false,
}));
vi.mock("@repo/hooks", async () => {
  const { membersHookMocks } =
    await import("@repo/hooks/members-settings-fixtures");
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    ...membersHookMocks(state, vi.fn),
    useChatOnly: () => false,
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
    useDefaultInviteRole: (configuredId: string | null, mayInvite: boolean) => (
      state.mayInvite.push(mayInvite),
      {
        options: state.roles,
        selectedId: configuredId,
        dangling: false,
        loading: false,
        failed: false,
      }
    ),
  };
});

import type { SettingsPagesContext } from "@repo/hooks";
import { MembersPage } from "./members-page";

const OFFICER = MEMBERS_OFFICER_PERMISSIONS;
const context = (permissions: string[] = OFFICER): SettingsPagesContext => ({
  permissions,
  platform: "web",
  newSettings: true,
});

const member = classMemberFixture;
const ALUMNI_LINK = {
  id: "l1",
  role: "Alumni",
  extraRoles: [],
  token: "tok-alumni",
  status: "pending",
  expires_at: "2026-12-28T17:00:00",
};

/** The Invited row: its link and the count beside it. */
const invitedRow = () => {
  const link = screen.getByRole("link", { name: "Invited" });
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
      default_invite_role_id: null,
    };
    state.configFailed = false;
    state.pendingKeys = new Set();
    state.invitedWaiting = 4;
    state.invitedLoaded = true;
    state.joinOn = true;
    state.joinFailed = false;
    state.joinLinks = [ALUMNI_LINK];
    ({ fields: state.fields, classes: state.classes } = membersSeedFixture());
    state.fieldsFailed = false;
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
      state.createClass,
      state.setMentionable,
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
      "Join link",
      "/join?token=tok-alumni",
      "Works until Monday, December 28",
      "They join as",
      "Invited",
      "Role for new invites",
      "Members",
      "Member fields",
      "Pledge class",
    ].map((word) => text.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(screen.getByRole("link", { name: "Invited" })).toHaveAttribute(
      "href",
      "/members?tab=invited",
    );
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Join link" })).toBeChecked();
    expect(screen.getByText("2")).toBeInTheDocument();
    // The newest class: the list is oldest first.
    expect(screen.getByText("Fall 2026")).toBeInTheDocument();
  });

  it("turns nicknames off for the chapter from their switch (#8231)", async () => {
    render(<MembersPage context={context()} />);
    await userEvent.click(
      screen.getByRole("switch", { name: "Members can pick nicknames" }),
    );
    expect(state.patch).toHaveBeenCalledWith({ nicknames_enabled: false });
  });

  it("says an empty Invited list as 0 waiting", () => {
    state.invitedWaiting = 0;
    render(<MembersPage context={context()} />);
    expect(invitedRow().textContent).toBe("Invited0");
    expect(screen.getByRole("link", { name: "Invited" })).toHaveAttribute(
      "href",
      "/members?tab=invited",
    );
  });

  it("opens the Invited list, and Back is this page", async () => {
    inSettings("/settings/chapter/members", (level) => (
      <MembersPage context={context()} {...level} />
    ));
    await userEvent.click(screen.getByRole("link", { name: "Invited" }));
    expect(window.location.pathname + window.location.search).toBe(
      "/members?tab=invited",
    );
    expect(screen.queryByRole("link", { name: "Invited" })).toBeNull();
    await goBack();
    expect(screen.getByRole("link", { name: "Invited" })).toBeInTheDocument();
  });

  it("draws the Invited row with no count while its list loads or has failed", () => {
    state.invitedLoaded = false;
    render(<MembersPage context={context()} />);
    expect(screen.getByRole("link", { name: "Invited" })).toHaveAttribute(
      "href",
      "/members?tab=invited",
    );
    expect(invitedRow().textContent).toBe("Invited");
  });

  it("draws only the rows the viewer can change", () => {
    render(
      <MembersPage
        context={context(["chapter-config:view", "chapter-config:manage"])}
      />,
    );
    expect(screen.queryByText("Invited")).toBeNull();
    expect(screen.queryByText("Join link")).toBeNull();
    expect(screen.getByText("Role for new invites")).toBeInTheDocument();
    expect(screen.getByText("Member fields")).toBeInTheDocument();
    expect(screen.queryByText("Pledge class")).toBeNull();
  });

  it("reads who the default role may be only with members:invite (#7637)", () => {
    state.mayInvite = [];
    const first = render(
      <MembersPage
        context={context(["chapter-config:view", "chapter-config:manage"])}
      />,
    );
    expect(state.mayInvite.length).toBeGreaterThan(0);
    expect(state.mayInvite.every((asked) => asked === false)).toBe(true);
    first.unmount();
    state.mayInvite = [];
    render(<MembersPage context={context()} />);
    expect(state.mayInvite.every((asked) => asked === true)).toBe(true);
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

  it("draws the config rows' shape while the config loads", () => {
    state.config = undefined;
    render(<MembersPage context={context()} />);
    expect(
      screen.queryByRole("switch", { name: "Members can pick nicknames" }),
    ).toBeNull();
    expect(screen.getByText("Member fields")).toBeInTheDocument();
  });

  it("says a failed config read once, with Try again", async () => {
    state.configFailed = true;
    render(<MembersPage context={context()} />);
    expect(screen.getAllByText("Couldn't load these settings")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetchConfig).toHaveBeenCalled();
  });

  it("turns the join link off from its card, only after asking", async () => {
    render(<MembersPage context={context()} />);
    const off = async (answer: string) => {
      await userEvent.click(screen.getByRole("switch", { name: "Join link" }));
      const dialog = await screen.findByRole("dialog", {
        name: "Turn off the join link?",
      });
      await userEvent.click(
        within(dialog).getByRole("button", { name: answer }),
      );
    };
    await off("Cancel");
    expect(state.turn).not.toHaveBeenCalled();
    await off("Turn off");
    expect(state.turn).toHaveBeenCalledWith(false);
  });

  it("holds the join link's place until it is read, and says when it couldn't be", async () => {
    state.joinOn = null;
    state.joinLinks = [];
    const { unmount } = render(<MembersPage context={context()} />);
    expect(screen.queryByText("Join link")).toBeNull();
    expect(screen.queryByText("Couldn't load the join link")).toBeNull();
    unmount();
    state.joinFailed = true;
    render(<MembersPage context={context()} />);
    expect(screen.getByText("Couldn't load the join link")).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Join link" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetchLinks).toHaveBeenCalled();
  });

  it("copies one link, and that link's own button says how it went (#8554)", async () => {
    state.joinLinks = [
      ALUMNI_LINK,
      {
        id: "l2",
        role: "New Member",
        extraRoles: [],
        token: "tok-new",
        status: "pending",
        expires_at: "2026-12-28T17:00:00",
      },
    ];
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText");
    render(<MembersPage context={context()} />);
    const second = screen.getAllByRole("button", { name: "Copy link" })[1]!;
    await user.click(second);
    expect(write).toHaveBeenCalledWith(
      `${window.location.origin}/join?token=tok-new`,
    );
    await vi.waitFor(() => expect(second).toHaveAccessibleName("Copied"));
    expect(screen.getAllByRole("button", { name: "Copy link" })).toHaveLength(
      1,
    );

    write.mockRejectedValueOnce(new Error("refused"));
    await user.click(second);
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: "Couldn't copy the link" }),
      ),
    );
  });

  it("says a join link that couldn't turn on", async () => {
    state.joinOn = false;
    state.joinLinks = [];
    state.turn.mockRejectedValueOnce(new Error("nope"));
    render(<MembersPage context={context()} />);
    expect(screen.queryByText("They join as")).toBeNull();
    await userEvent.click(screen.getByRole("switch", { name: "Join link" }));
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Couldn't turn the join link on.",
        }),
      ),
    );
  });

  describe("Member fields", () => {
    it("opens from its row, and Back returns to the page", async () => {
      inSettings("/settings/chapter/members", (level) => (
        <MembersPage context={context()} {...level} />
      ));
      await userEvent.click(
        screen.getByRole("button", { name: "Member fields" }),
      );
      expect(
        screen.getByRole("list", { name: "Member fields" }),
      ).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Hometown" }));
      expect(screen.getByRole("textbox", { name: "Name" })).toBeVisible();
      // The browser's Back goes up one page, and so does the page's own arrow.
      await goBack();
      expect(
        screen.getByRole("list", { name: "Member fields" }),
      ).toBeInTheDocument();
      await userEvent.click(
        screen.getByRole("button", { name: "Members and invites" }),
      );
      expect(await screen.findByText("Invited")).toBeInTheDocument();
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
      await vi.waitFor(() =>
        expect(toast).toHaveBeenCalledWith(
          expect.objectContaining({
            tone: "error",
            line: "Couldn't rename Hometown.",
          }),
        ),
      );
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
      inSettings("/settings/chapter/members?view=fields&item=f1", (level) => (
        <MembersPage context={context()} {...level} />
      ));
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

    it("saves Sensitive as itself, and who can see the field", async () => {
      render(<MembersPage context={context()} view="fields" item="f1" />);
      await userEvent.click(screen.getByRole("switch", { name: "Sensitive" }));
      await userEvent.click(
        screen.getByRole("button", { name: /Permissions/ }),
      );
      const other = (await screen.findAllByRole("option")).find(
        (option) => option.getAttribute("aria-selected") !== "true",
      )!;
      await userEvent.click(other);
      expect(state.updateField.mock.calls.map(([sent]) => sent)).toEqual([
        { id: "f1", body: { sensitive: true } },
        { id: "f1", body: { visibility: expect.any(String) } },
      ]);
    });

    it("adds and removes a pick-one field's options", async () => {
      state.fields![1] = {
        ...state.fields![1],
        type: "select",
        options: { choices: ["S", "M"] },
      };
      render(<MembersPage context={context()} view="fields" item="f2" />);
      await userEvent.type(
        screen.getByRole("textbox", { name: "Add an option" }),
        "L{Enter}",
      );
      await userEvent.click(screen.getByRole("button", { name: "Remove S" }));
      expect(
        state.updateField.mock.calls.map(([sent]) => sent.body.options.choices),
      ).toEqual([["S", "M", "L"], ["M"]]);
    });

    it("deletes a field only after asking", async () => {
      render(<MembersPage context={context()} view="fields" item="f2" />);
      // Delete is the field's one action: a button, not a ⋯ (#7900).
      expect(
        screen.queryByRole("button", { name: "More for Shirt size" }),
      ).not.toBeInTheDocument();
      await userEvent.click(
        screen.getByRole("button", { name: "Delete field" }),
      );
      expect(state.deleteField).not.toHaveBeenCalled();
      const dialog = await screen.findByRole("dialog");
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Delete field" }),
      );
      expect(state.deleteField).toHaveBeenCalledWith("f2");
    });

    it("keeps what Add a field holds, whichever way it is left", async () => {
      inSettings("/settings/chapter/members?view=fields", (level) => (
        <MembersPage context={context()} {...level} />
      ));
      const add = () =>
        userEvent.click(screen.getByRole("button", { name: "Add a field" }));
      const name = () => screen.getByRole("textbox", { name: "Name" });
      await add();
      expect(screen.queryByText("Draft restored")).toBeNull();
      await userEvent.type(name(), "Major");
      await goBack();
      await add();
      expect(name()).toHaveValue("Major");
      // The arrow asks nothing: it keeps it too.
      await userEvent.click(
        screen.getByRole("button", { name: "Member fields" }),
      );
      await screen.findByRole("list", { name: "Member fields" });
      await add();
      expect(name()).toHaveValue("Major");
      await userEvent.click(screen.getByRole("button", { name: "Discard" }));
      expect(name()).toHaveValue("");
      expect(screen.queryByText("Draft restored")).toBeNull();
      expect(state.createField).not.toHaveBeenCalled();
    });

    it("saves a name typed when Back leaves the field with the cursor in it", async () => {
      inSettings("/settings/chapter/members?view=fields", (level) => (
        <MembersPage context={context()} {...level} />
      ));
      await userEvent.click(screen.getByRole("button", { name: "Hometown" }));
      await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "!");
      await goBack();
      expect(state.updateField).toHaveBeenCalledWith({
        id: "f1",
        body: { label: "Hometown!" },
      });
    });

    it("holds Add field until the field has a name, then makes it", async () => {
      state.createField.mockImplementation(async () => {
        state.fields = [
          ...state.fields!,
          { ...state.fields![0], id: "f3", key: "major", label: "Major" },
        ];
        return { id: "f3" };
      });
      inSettings("/settings/chapter/members?view=fields&item=new", (level) => (
        <MembersPage context={context()} {...level} />
      ));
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
      // Made, it opens in the empty field's place.
      expect(
        await screen.findByRole("button", { name: "Delete field" }),
      ).toBeInTheDocument();
    });
  });

  describe("Pledge class", () => {
    it("opens from its row with each class's count and @mention switch", async () => {
      inSettings("/settings/chapter/members", (level) => (
        <MembersPage context={context()} {...level} />
      ));
      await userEvent.click(
        screen.getByRole("button", { name: "Pledge class" }),
      );
      expect(screen.getByText("Spring 2026")).toBeInTheDocument();
      expect(screen.getByText("2 members")).toBeInTheDocument();
      expect(screen.getByText("No members")).toBeInTheDocument();
      expect(
        screen.getByRole("switch", { name: "Anyone can @mention Fall 2026" }),
      ).toBeChecked();
    });

    it("saves a class's @mention switch on the flip", async () => {
      render(<MembersPage context={context()} view="classes" />);
      await userEvent.click(
        screen.getByRole("switch", { name: "Anyone can @mention Fall 2026" }),
      );
      expect(state.setMentionable).toHaveBeenCalledWith({
        id: "g2",
        mentionable: false,
      });
    });

    // #6529: the order, the class tools and the member editor moved to
    // the Directory's order view.
    it("points to the Directory's order view, with no grips or member editor", () => {
      render(<MembersPage context={context()} view="classes" item="c2" />);
      expect(
        screen.getByRole("link", {
          name: "Pledge class and order are in the Directory",
        }),
      ).toHaveAttribute("href", "/members?sort=order:asc");
      expect(screen.queryByRole("button", { name: /^Reorder/ })).toBeNull();
      expect(screen.queryByRole("textbox")).toBeNull();
      expect(screen.queryByRole("button", { name: /Add a member/ })).toBeNull();
    });

    it("adds a chapter's first class here, since the order view needs one", async () => {
      state.classes = [];
      render(<MembersPage context={context()} view="classes" />);
      expect(
        screen.queryByRole("link", {
          name: "Pledge class and order are in the Directory",
        }),
      ).toBeNull();
      await userEvent.type(
        screen.getByRole("textbox", { name: "Add Pledge class" }),
        "Spring 2027{Enter}",
      );
      expect(state.createClass).toHaveBeenCalledWith("Spring 2027");
    });
  });
});
