// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { WhoPicker } from "./who-picker";

// The shared useWhoDirectory itself (#5502), not the barrel stand-in the
// other picker specs use: its reads are stubbed at their own modules, which
// its relative imports resolve to. The members read is out; the roster
// answers.
const refetch = vi.hoisted(() => ({
  members: vi.fn(),
  roster: vi.fn(),
  roles: vi.fn(),
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMembers: () => ({
    data: undefined,
    isError: true,
    refetch: refetch.members,
  }),
  useChapterRoster: () => ({
    data: [
      { user_id: "u-jo", display_name: "Jo Park" },
      { user_id: "u-sam", display_name: "Sam Ortiz" },
    ],
    isError: false,
    refetch: refetch.roster,
  }),
  useMemberDisplayNames: () => ({
    avatarTintFor: () => null,
    nameFor: () => null,
    avatarFor: () => null,
  }),
}));
vi.mock("@repo/hooks/use-roles", () => ({
  useRoles: () => ({
    data: [{ id: "role-rush", name: "Recruitment Committee" }],
    isError: false,
    refetch: refetch.roles,
  }),
}));
vi.mock("@repo/hooks/use-role-tiers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-role-tiers")>()),
  useRoleTiers: () => ({ data: [], isError: false, refetch: vi.fn() }),
}));
vi.mock("@repo/hooks/use-groups", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-groups")>()),
  useGroups: () => ({ data: [], isError: false, refetch: vi.fn() }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-user")>()),
  useViewerUserId: () => "u-jo",
}));

describe("WhoPicker while the members read is out (#5502)", () => {
  it("lets the roster stand in, so one person can still be picked", async () => {
    const onChange = vi.fn();
    render(<WhoPicker value={null} onChange={onChange} allow="person" />);

    await userEvent.click(screen.getByRole("button", { name: "Who" }));

    expect(
      screen.queryByText("Couldn't load the chapter's members."),
    ).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: /Sam Ortiz/ }));
    expect(onChange).toHaveBeenCalledWith({ kind: "person", userId: "u-sam" });
  });

  it("says the roles couldn't load, with Try again, instead of offering each as empty", async () => {
    render(<WhoPicker value={null} onChange={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "Who" }));
    await userEvent.click(
      screen.getByRole("tab", { name: "Roles and classes" }),
    );

    expect(
      screen.getByText("Couldn't load your chapter's roles and classes."),
    ).toBeTruthy();
    expect(screen.queryByText("Recruitment Committee")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch.members).toHaveBeenCalled();
    expect(refetch.roster).toHaveBeenCalled();
    expect(refetch.roles).toHaveBeenCalled();
  });
});
