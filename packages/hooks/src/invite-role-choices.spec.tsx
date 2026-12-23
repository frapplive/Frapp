import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useInviteRoleChoices } from "./invite-role-choices";

const reads = vi.hoisted(() => ({
  roles: [] as unknown[],
  invitable: undefined as string[] | undefined,
  defaultInviteRoleId: null as string | null,
}));

vi.mock("./use-roles", () => ({
  useRoles: () => ({ data: reads.roles }),
}));
vi.mock("./use-invites", () => ({
  useInvitableRoleIds: () => ({ data: reads.invitable }),
}));
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => ({ data: { kind: "chapter" } }),
}));
vi.mock("./use-org-config", () => ({
  useOrgConfig: () => ({
    data: { default_invite_role_id: reads.defaultInviteRoleId },
  }),
}));

const role = (
  id: string,
  name: string,
  system_key: string | null = null,
  permissions: string[] = ["members:view"],
) => ({ id, name, system_key, permissions, is_system: !!system_key });

/** A chapter that renamed its base roles, listed out of base order. */
const ROLES = [
  role("r-alumni", "Grads", "ALUMNI"),
  role("r-social", "Social chair"),
  role("r-everyone", "Everyone", "EVERYONE"),
  role("r-actives", "Brothers", "MEMBER"),
  role("r-president", "President", "PRESIDENT", ["*"]),
  role("r-photographer", "Photographer"),
  role("r-new", "Pledges", "NEW_MEMBER"),
];

describe("useInviteRoleChoices (#8315)", () => {
  beforeEach(() => {
    reads.roles = ROLES;
    reads.invitable = undefined;
    reads.defaultInviteRoleId = null;
  });

  it("keeps choices and defaultRole as before: No role first, then by name, never a locked role", () => {
    const { result } = renderHook(() => useInviteRoleChoices());
    expect(result.current.choices.map((choice) => choice.label)).toEqual([
      "No role",
      "Brothers",
      "Grads",
      "Photographer",
      "Pledges",
      "Social chair",
    ]);
    expect(result.current.defaultRole).toBe("Everyone");
  });

  it("splits them into Everyone, the base roles in base order, and the rest by name", () => {
    const { result } = renderHook(() => useInviteRoleChoices());
    expect(result.current.everyone).toEqual({
      id: "r-everyone",
      name: "Everyone",
      label: "No role",
    });
    // New Member, Actives, Alumni, whatever the chapter calls them.
    expect(result.current.bases.map((choice) => choice.id)).toEqual([
      "r-new",
      "r-actives",
      "r-alumni",
    ]);
    expect(result.current.extras.map((choice) => choice.name)).toEqual([
      "Photographer",
      "Social chair",
    ]);
  });

  it("offers only what the caller may invite into, once that list loads", () => {
    reads.invitable = ["r-everyone", "r-new", "r-photographer"];
    const { result } = renderHook(() => useInviteRoleChoices());
    expect(result.current.everyone?.id).toBe("r-everyone");
    expect(result.current.bases.map((choice) => choice.id)).toEqual(["r-new"]);
    expect(result.current.extras.map((choice) => choice.id)).toEqual([
      "r-photographer",
    ]);
  });

  it("has no Everyone choice when the caller can't invite into it", () => {
    reads.invitable = ["r-actives", "r-social"];
    reads.defaultInviteRoleId = "r-actives";
    const { result } = renderHook(() => useInviteRoleChoices());
    expect(result.current.everyone).toBeUndefined();
    expect(result.current.defaultRole).toBe("Brothers");
    expect(result.current.bases.map((choice) => choice.name)).toEqual([
      "Brothers",
    ]);
    expect(result.current.extras.map((choice) => choice.name)).toEqual([
      "Social chair",
    ]);
  });
});
