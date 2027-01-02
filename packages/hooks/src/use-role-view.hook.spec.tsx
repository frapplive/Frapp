import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RolesPageData } from "./roles-page";
import { roleFixture } from "./roles-page-fixtures";
import { normalizeTieredRoles } from "./role-tiers";
import { useRoleView } from "./use-role-view";

/**
 * A role, opened: the Included in switches (#8816), and what they do to
 * Non-chapter business.
 */
const save = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
vi.mock("./use-roles", () => ({
  useUpdateRole: () => save,
  useDeleteRole: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("./role-menu-steps", () => ({
  useRoleMenuSteps: () => ({ stepsFor: () => [], deleteFor: () => [] }),
}));
vi.mock("./use-who-can", () => ({ useRolePermissionToggle: vi.fn() }));

const TIERS = [{ id: "t1", name: "Chairs", position: 1, permissions: [] }];

/** The role's page, from the row as `GET /v1/roles` sends it. */
function view(
  extra: Record<string, unknown> = {},
  {
    canManage = true,
    isOffline = false,
    tiers = TIERS,
    president = true,
    held = ["roles:manage"],
  }: {
    canManage?: boolean;
    isOffline?: boolean;
    tiers?: object[];
    president?: boolean;
    held?: string[];
  } = {},
) {
  const failed = vi.fn();
  const [role] = normalizeTieredRoles([
    roleFixture("r1", "Studying abroad", null, 0, extra),
  ]);
  const data = {
    roles: [role],
    tiers,
    canManage,
    reach: {
      wildcard: president,
      known: true,
      rank: 0,
      held: new Set(president ? ["*"] : held),
    },
    memberCounts: null,
    holders: new Map(),
    words: { singular: "tier", plural: "tiers", Singular: "Tier" },
  } as unknown as RolesPageData;
  const { result } = renderHook(() =>
    useRoleView(data, role!, { isOffline, failed, onDeleted: vi.fn() }),
  );
  return { page: result.current, failed, now: () => result.current };
}

beforeEach(() => {
  save.mutateAsync.mockReset().mockResolvedValue({});
  save.isPending = false;
});

describe("useRoleView's Included in", () => {
  it("lists the four areas in order, all on for a row from before the switches", () => {
    const { page } = view();
    expect(
      page.inclusions.map(({ title, symbol, on }) => [title, symbol, on]),
    ).toEqual([
      ["Events for everyone", "calendar", true],
      ["Tasks for everyone", "task", true],
      ["Study hours", "study", true],
      ["Points", "points", true],
    ]);
  });

  it.each([
    ["events", "included_in_events"],
    ["tasks", "included_in_tasks"],
    ["study_hours", "included_in_study_hours"],
    ["points", "included_in_points"],
  ])(
    "reads %s from its own field, and saves only that",
    async (area, field) => {
      const { page } = view({ [field]: false });
      expect(
        page.inclusions.filter((row) => !row.on).map((row) => row.area),
      ).toEqual([area]);
      await act(async () =>
        page.inclusions.find((row) => row.area === area)!.set(true),
      );
      expect(save.mutateAsync).toHaveBeenCalledExactlyOnceWith({
        id: "r1",
        body: { [field]: true },
      });
    },
  );

  it("keeps every one of several quick flips, each shown at once (#8816)", async () => {
    const landed: (() => void)[] = [];
    save.mutateAsync.mockImplementation(
      () => new Promise<void>((resolve) => landed.push(resolve)),
    );
    const { page, now } = view();
    const on = () => now().inclusions.map((row) => row.on);
    // Pressed on one render, before the first save is back.
    await act(async () => {
      page.inclusions[0]!.set(false);
      page.inclusions[1]!.set(false);
      page.setMentionable(true);
    });
    expect(on()).toEqual([false, false, true, true]);
    expect(now().mentionable).toBe(true);
    expect(now().pickableLocked).toBe("Only when fully included");
    expect(save.mutateAsync).toHaveBeenCalledTimes(1);
    await act(async () => landed[0]!());
    await act(async () => landed[1]!());
    await act(async () => landed[2]!());
    expect(save.mutateAsync.mock.calls.map(([sent]) => sent.body)).toEqual([
      { included_in_events: false },
      { included_in_tasks: false },
      { mentionable: true },
    ]);
  });

  it("says a failed save once, naming the role, and goes back", async () => {
    const error = new Error("nope");
    save.mutateAsync.mockRejectedValue(error);
    const { page, failed, now } = view();
    await act(async () => page.inclusions[0]!.set(false));
    await waitFor(() => expect(now().inclusions[0]!.on).toBe(true));
    expect(failed).toHaveBeenCalledExactlyOnceWith(
      "Couldn't update Studying abroad",
      error,
    );
  });

  it("holds Color while offline and while a pick is saving", () => {
    expect(view().page.colorHeld).toBe(false);
    expect(view({}, { isOffline: true }).page.colorHeld).toBe(true);
    save.isPending = true;
    expect(view().page.colorHeld).toBe(true);
  });

  it("keeps the rows, locked, for a viewer who can't change the role", () => {
    const { page } = view({ included_in_events: false }, { canManage: false });
    expect(page.lockedReason).toBeTruthy();
    expect(page.inclusions.map((row) => row.on)).toEqual([
      false,
      true,
      true,
      true,
    ]);
  });

  it("has none on the Everyone role, or on one members pick themselves", () => {
    expect(view({ system_key: "EVERYONE" }).page.inclusions).toEqual([]);
    expect(view({ self_assignable: true }).page.inclusions).toEqual([]);
  });
});

describe("useRoleView's Non-chapter business", () => {
  it.each([
    "included_in_events",
    "included_in_tasks",
    "included_in_study_hours",
    "included_in_points",
  ])("is locked, with what is in the way, while %s is off", (field) => {
    expect(view({ [field]: false }).page.pickableLocked).toBe(
      "Only when fully included",
    );
  });

  it("is locked while it can do something", () => {
    expect(view({ permissions: ["events:create"] }).page.pickableLocked).toBe(
      "Only with no permissions",
    );
  });

  it("is locked while it is in a tier", () => {
    expect(view({ tier_id: "t1" }).page.pickableLocked).toBe(
      "Outside the tiers only",
    );
  });

  it("is offered to a role with nothing in the way, and turned off once on", () => {
    expect(view().page.pickableLocked).toBeNull();
    expect(view({ self_assignable: true }).page.pickableLocked).toBeNull();
  });

  it("is locked for a viewer who can't change the role", () => {
    const { page } = view({}, { canManage: false });
    expect(page.pickableLocked).toBe(page.lockedReason);
  });
});

describe("what a role page can't change", () => {
  it("keeps Everyone's name and tier", () => {
    const { page } = view({ system_key: "EVERYONE" });
    expect(page.nameLocked).toBe("Built-in role");
    expect(page.tierLocked).toBe("Built-in role");
  });

  it("keeps the tier of Actives, but not its name", () => {
    const { page } = view({ system_key: "MEMBER" });
    expect(page.nameLocked).toBeNull();
    expect(page.tierLocked).toBe("Built-in role");
  });

  it("says why a role has only one place to be", () => {
    expect(view({ self_assignable: true }).page.tierLocked).toBe(
      "Non-chapter business",
    );
    expect(view({}, { tiers: [] }).page.tierLocked).toBe("No tiers yet");
  });

  it("locks neither on a role of the chapter's own", () => {
    const { page } = view();
    expect(page.nameLocked).toBeNull();
    expect(page.tierLocked).toBeNull();
  });
});

describe("useRoleView's email", () => {
  const PRESIDENT = { permissions: ["*"], system_key: "president" };

  it("is the President's to set on their own role, which is locked", () => {
    const { page } = view(PRESIDENT);
    expect(page).toMatchObject({
      editable: false,
      email: { removable: true, settable: true },
    });
    expect(view(PRESIDENT, { president: false }).page.email).toMatchObject({
      removable: false,
      settable: false,
    });
  });

  it("is set by whoever may edit any other role", () => {
    expect(view().page.email).toEqual({
      removable: true,
      settable: true,
      lockedReason: null,
    });
    expect(view({}, { canManage: false }).page.email).toMatchObject({
      removable: false,
      settable: false,
    });
  });

  it("is set only by an officer who holds what the role carries, and removed by any who may edit it", () => {
    const treasurer = { permissions: ["finances:manage"], tier_id: "t1" };
    const officer = { president: false };
    expect(view(treasurer, officer).page.email).toEqual({
      removable: true,
      settable: false,
      lockedReason: "Locked for your role",
    });
    expect(
      view(treasurer, { ...officer, held: ["roles:manage", "finances:manage"] })
        .page.email.settable,
    ).toBe(true);
  });
});
