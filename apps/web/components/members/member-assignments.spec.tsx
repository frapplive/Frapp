import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { updateRoles, permissions, mockToast, baseRoles } = vi.hoisted(() => ({
  updateRoles: vi.fn(),
  permissions: { current: ["*"] as string[] },
  mockToast: vi.fn(),
  // The chapter's base roles, off unless a test seeds them (#5802).
  baseRoles: { current: [] as ReturnType<typeof Object>[] },
}));

const TIERS = [
  {
    id: "t-exec",
    name: "Exec board",
    position: 1,
    permissions: [],
    mentionable: true,
  },
  {
    id: "t-chairs",
    name: "Chairs",
    position: 2,
    permissions: [],
    mentionable: true,
  },
];

function role(id: string, name: string, tier_id: string | null, extra = {}) {
  return {
    id,
    name,
    color: null,
    permissions: [] as string[],
    is_system: false,
    system_key: null as string | null,
    display_order: 1,
    mentionable: true,
    tier_id,
    permission_overrides: {},
    self_assignable: false,
    ...extra,
  };
}

const ROLES = [
  role("r-pres", "President", "t-exec", { permissions: ["*"] }),
  role("r-sec", "Corresponding Secretary", "t-exec", {
    permissions: ["members:view"],
  }),
  role("r-social", "Social chair", "t-chairs"),
  role("r-rush", "Rush chair", "t-chairs"),
  role("r-everyone", "Everyone", null, {
    system_key: "EVERYONE",
    is_system: true,
  }),
  role("r-floor", "Floor 2", "t-chairs", { display_order: 2 }),
  role("r-tree", "Tree", "t-chairs", { display_order: 3 }),
];

vi.mock("@/components/roles/use-roles-data", () => ({
  useRolesData: () => ({
    roles: [...ROLES, ...baseRoles.current],
    rolesQuery: { data: [...ROLES, ...baseRoles.current], isError: false },
    tiers: TIERS,
    reach: {
      wildcard: permissions.current.includes("*"),
      known: true,
      rank: 1,
      held: new Set(permissions.current),
    },
    canManage:
      permissions.current.includes("*") ||
      permissions.current.includes("roles:manage"),
  }),
}));

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ASSIGN_COPY: actual.ASSIGN_COPY,
    chipToggleName: actual.chipToggleName,
    cutChips: actual.cutChips,
    memberAssignmentSections: actual.memberAssignmentSections,
    memberAboutChips: actual.memberAboutChips,
    memberRoleChips: actual.memberRoleChips,
    needsBaseRole: actual.needsBaseRole,
    NO_BASE_ROLE_LABEL: actual.NO_BASE_ROLE_LABEL,
    useIsPermissionHidden: () => () => false,
    usePledgeClasses: () => ({
      data: [{ id: "pc-1", name: "Fall 2025" }],
    }),
    useMyPermissions: () => ({ data: { permissions: permissions.current } }),
    useUpdateMemberRoles: () => ({ mutateAsync: updateRoles }),
  };
});

vi.mock("@/lib/hooks/use-toast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

import { MemberAssignments } from "./member-assignments";

type About = {
  pledgeClassId: string | null;
  graduationYear: number | null;
  major: string | null;
};

const ABOUT: About = {
  pledgeClassId: "pc-1",
  graduationYear: 2029,
  major: "Mechanical Engineering",
};

function renderIt(roleIds = ["r-sec", "r-everyone"], about: About = ABOUT) {
  return render(
    <MemberAssignments
      memberId="m1"
      userId="u1"
      roleIds={roleIds}
      displayName="Jimmy Mitchell"
      about={about}
    />,
  );
}

beforeEach(() => {
  permissions.current = ["*"];
  baseRoles.current = [];
  updateRoles.mockReset().mockResolvedValue({});
  mockToast.mockReset();
});

describe("MemberAssignments (Paul, 2026-11-19)", () => {
  it("shows roles, with the Everyone role left out, then About apart from them (#6290)", () => {
    renderIt();
    const roles = screen.getByRole("region", { name: "Roles" });
    const about = screen.getByRole("region", { name: "About" });
    expect(roles).toHaveTextContent("Corresponding Secretary");
    expect(roles).not.toHaveTextContent("Everyone");
    expect(roles).not.toHaveTextContent("Fall 2025");
    expect(about).toHaveTextContent("Fall 2025");
    expect(about).toHaveTextContent(/Class of 2029/);
    expect(about).toHaveTextContent("Mechanical Engineering");
    // Read-only: it changes with the member's details.
    expect(within(about).queryByRole("button", { name: /Remove/ })).toBeNull();
    expect(screen.queryByRole("region", { name: "Groups" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add to group" })).toBeNull();
  });

  it("draws no About row for a member with none of its details", () => {
    renderIt(undefined, {
      pledgeClassId: null,
      graduationYear: null,
      major: null,
    });
    expect(screen.queryByRole("region", { name: "About" })).toBeNull();
  });

  it("shows the top three roles by rank, then +N more that opens the rest in place (#5783)", async () => {
    const user = userEvent.setup();
    renderIt([
      "r-tree",
      "r-rush",
      "r-floor",
      "r-sec",
      "r-social",
      "r-pres",
      "r-everyone",
    ]);
    const roles = screen.getByRole("region", { name: "Roles" });
    const chipNames = () =>
      within(roles)
        .getAllByRole("listitem")
        .map((li) => li.textContent?.trim())
        .filter(
          (text) =>
            text &&
            !text.startsWith("+") &&
            !["Show less", "Add role"].includes(text),
        );
    expect(chipNames()).toEqual([
      "President",
      "Corresponding Secretary",
      "Rush chair",
    ]);
    const more = within(roles).getByRole("button", { name: "+3 more roles" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await user.click(more);
    expect(chipNames()).toEqual([
      "President",
      "Corresponding Secretary",
      "Rush chair",
      "Social chair",
      "Floor 2",
      "Tree",
    ]);
    // Opened, a hidden chip can be taken away too.
    expect(
      within(roles).getByRole("button", { name: "Remove Tree" }),
    ).toBeInTheDocument();
    const less = within(roles).getByRole("button", { name: "Show less roles" });
    expect(less).toHaveAttribute("aria-expanded", "true");
    await user.click(less);
    expect(chipNames()).toHaveLength(3);
  });

  it("takes away a member's last role at once, leaving them Everyone", async () => {
    const user = userEvent.setup();
    renderIt(["r-sec", "r-everyone"]);
    await user.click(
      screen.getByRole("button", { name: "Remove Corresponding Secretary" }),
    );
    await waitFor(() =>
      expect(updateRoles).toHaveBeenCalledWith({
        id: "m1",
        role_ids: ["r-everyone"],
      }),
    );
  });

  it("gives a role from the list under its tier, saving as it is ticked", async () => {
    const user = userEvent.setup();
    renderIt();
    await user.click(screen.getByRole("button", { name: "Add role" }));
    const list = screen.getByRole("dialog", {
      name: "Roles for Jimmy Mitchell",
    });
    const headings = within(list)
      .getAllByRole("group")
      .map((g) => g.getAttribute("aria-label"));
    expect(headings).toEqual(["Exec board", "Chairs"]);

    await user.click(
      within(list).getByRole("menuitemcheckbox", { name: /Social chair/ }),
    );
    await waitFor(() =>
      expect(updateRoles).toHaveBeenCalledWith({
        id: "m1",
        role_ids: ["r-sec", "r-social", "r-everyone"],
      }),
    );

    // The President's role is listed but moves only by Transfer presidency.
    expect(
      within(list).getByRole("menuitemcheckbox", { name: /President/ }),
    ).toBeDisabled();
  });

  it("says under each role it can give what that role can do (#6744)", async () => {
    const user = userEvent.setup();
    renderIt();
    await user.click(screen.getByRole("button", { name: "Add role" }));
    const list = screen.getByRole("dialog", {
      name: "Roles for Jimmy Mitchell",
    });
    const social = within(list).getByRole("menuitemcheckbox", {
      name: /Social chair/,
    });
    const summary = social.querySelector("[data-role-summary]");
    expect(summary?.textContent).toMatch(
      /^(Manages|Sees|No extra permissions|Can do everything)/,
    );
    // A role it can't give says why in full, not the summary.
    const president = within(list).getByRole("menuitemcheckbox", {
      name: /President/,
    });
    expect(president.querySelector("[data-role-summary]")).toBeNull();
  });

  // #5752: a tick used to disable every row while it saved, which dropped
  // focus to the page; the profile panel took it back, and that closed the
  // list after each pick. Now the ticked row shows its new state at once and
  // keeps focus, and other ticks queue behind its save.
  it("shows a tick at once and keeps the list open for more while it saves", async () => {
    const user = userEvent.setup();
    let finish: () => void = () => {};
    updateRoles.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({});
        }),
    );
    renderIt();
    await user.click(screen.getByRole("button", { name: "Add role" }));
    const list = screen.getByRole("dialog", {
      name: "Roles for Jimmy Mitchell",
    });
    const social = within(list).getByRole("menuitemcheckbox", {
      name: /Social chair/,
    });
    await user.click(social);

    // Saving: ticked already, focus kept, waiting without being disabled.
    expect(social).toHaveAttribute("aria-checked", "true");
    expect(social).toHaveFocus();
    expect(social).not.toBeDisabled();
    expect(social).toHaveAttribute("aria-disabled", "true");
    // A second press on the same row while it saves does nothing.
    await user.click(social);
    expect(updateRoles).toHaveBeenCalledTimes(1);

    finish();
    await waitFor(() => expect(social).not.toHaveAttribute("aria-disabled"));
    expect(
      screen.getByRole("dialog", {
        name: "Roles for Jimmy Mitchell",
      }),
    ).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", {
          name: "Roles for Jimmy Mitchell",
        }),
      ).toBeNull(),
    );
  });

  it("gives two roles in one opening, the second built on the first", async () => {
    const user = userEvent.setup();
    let finish: () => void = () => {};
    updateRoles.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({});
        }),
    );
    renderIt(["r-sec", "r-everyone"]);
    await user.click(screen.getByRole("button", { name: "Add role" }));
    const list = screen.getByRole("dialog", {
      name: "Roles for Jimmy Mitchell",
    });
    await user.click(
      within(list).getByRole("menuitemcheckbox", { name: /Social chair/ }),
    );
    // The second tick comes before the first save answers.
    await user.click(
      within(list).getByRole("menuitemcheckbox", { name: /Rush chair/ }),
    );
    expect(updateRoles).toHaveBeenCalledTimes(1);
    expect(updateRoles).toHaveBeenLastCalledWith({
      id: "m1",
      role_ids: ["r-sec", "r-social", "r-everyone"],
    });

    finish();
    await waitFor(() => expect(updateRoles).toHaveBeenCalledTimes(2));
    expect(updateRoles).toHaveBeenLastCalledWith({
      id: "m1",
      role_ids: ["r-sec", "r-social", "r-rush", "r-everyone"],
    });
    expect(list).toBeInTheDocument();
    await waitFor(() =>
      expect(
        within(list).getByRole("menuitemcheckbox", { name: /Rush chair/ }),
      ).toHaveAttribute("aria-checked", "true"),
    );
    expect(
      within(list).getByRole("menuitemcheckbox", { name: /Social chair/ }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("closes the list on a click outside it", async () => {
    const user = userEvent.setup();
    renderIt();
    await user.click(screen.getByRole("button", { name: "Add role" }));
    expect(
      screen.getByRole("dialog", {
        name: "Roles for Jimmy Mitchell",
      }),
    ).toBeInTheDocument();
    await user.click(document.body);
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", {
          name: "Roles for Jimmy Mitchell",
        }),
      ).toBeNull(),
    );
  });

  it("builds a second quick tick on the first, before the profile re-reads", async () => {
    const user = userEvent.setup();
    renderIt(["r-sec", "r-everyone"]);
    await user.click(
      screen.getByRole("button", { name: "Remove Corresponding Secretary" }),
    );
    await waitFor(() => expect(updateRoles).toHaveBeenCalledTimes(1));
    // The profile prop still holds the old list; the chip is gone anyway.
    await waitFor(() =>
      expect(
        screen.queryByRole("button", {
          name: "Remove Corresponding Secretary",
        }),
      ).toBeNull(),
    );
    await user.click(screen.getByRole("button", { name: "Add role" }));
    const list = screen.getByRole("dialog", {
      name: "Roles for Jimmy Mitchell",
    });
    expect(
      within(list).getByRole("menuitemcheckbox", {
        name: /Corresponding Secretary/,
      }),
    ).toHaveAttribute("aria-checked", "false");
  });

  it("offers a plain member no way to change anything", () => {
    permissions.current = ["members:view"];
    renderIt();
    expect(screen.queryByRole("button", { name: /^Add/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
  });

  it("says what went wrong when a save is refused", async () => {
    const user = userEvent.setup();
    updateRoles.mockRejectedValue(new Error("Ranks at or above yours."));
    renderIt();
    await user.click(
      screen.getByRole("button", { name: "Remove Corresponding Secretary" }),
    );
    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Couldn't save roles" }),
      ),
    );
  });
});

describe("base roles (#5802)", () => {
  beforeEach(() => {
    baseRoles.current = [
      role("r-new", "New Member", "t-chairs", {
        system_key: "NEW_MEMBER",
        is_system: true,
      }),
      role("r-actives", "Actives", "t-chairs", {
        system_key: "MEMBER",
        is_system: true,
      }),
      role("r-alumni", "Alumni", null, {
        system_key: "ALUMNI",
        is_system: true,
      }),
    ];
  });

  it("says a member holds no base role, only to someone who can give one", () => {
    const { unmount } = renderIt(["r-sec", "r-everyone"]);
    expect(screen.getByText("No base role")).toBeInTheDocument();
    unmount();
    permissions.current = ["members:view"];
    renderIt(["r-sec", "r-everyone"]);
    expect(screen.queryByText("No base role")).toBeNull();
  });

  it("offers the base roles as one pick, and a new one replaces the old", async () => {
    const user = userEvent.setup();
    renderIt(["r-sec", "r-actives", "r-everyone"]);
    expect(screen.queryByText("No base role")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Add role" }));
    const list = screen.getByRole("dialog", {
      name: "Roles for Jimmy Mitchell",
    });
    expect(
      within(list).getByRole("menuitemradio", { name: /Actives/ }),
    ).toHaveAttribute("aria-checked", "true");
    await user.click(
      within(list).getByRole("menuitemradio", { name: /Alumni/ }),
    );
    await waitFor(() =>
      expect(updateRoles).toHaveBeenCalledWith({
        id: "m1",
        role_ids: ["r-sec", "r-alumni", "r-everyone"],
      }),
    );
  });
});
