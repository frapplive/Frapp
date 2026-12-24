import { act, renderHook } from "@testing-library/react";
import {
  SELF_ASSIGNABLE_LEAVES_OUT_CODE,
  SELF_ASSIGNABLE_REFUSAL_COPY,
  SELF_ASSIGNABLE_SWITCH_DESCRIPTION,
} from "@repo/validation";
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

/** The role's page, from the row as `GET /v1/roles` sends it. */
function view(
  extra: Record<string, unknown> = {},
  {
    canManage = true,
    isOffline = false,
  }: { canManage?: boolean; isOffline?: boolean } = {},
) {
  const failed = vi.fn();
  const [role] = normalizeTieredRoles([
    roleFixture("r1", "Studying abroad", null, 0, extra),
  ]);
  const data = {
    roles: [role],
    tiers: [],
    canManage,
    reach: { wildcard: true, known: true, rank: 0, held: new Set(["*"]) },
    memberCounts: null,
    holders: new Map(),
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
    expect(now().pickableDisabled).toBe(true);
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
    expect(now().inclusions[0]!.on).toBe(true);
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
  ])("is greyed, with the API's words, while %s is off", (field) => {
    const { page } = view({ [field]: false });
    expect(page.pickableDisabled).toBe(true);
    expect(page.pickableMeta).toBe(
      SELF_ASSIGNABLE_REFUSAL_COPY[SELF_ASSIGNABLE_LEAVES_OUT_CODE],
    );
  });

  it("is offered with all four on, and held offline", () => {
    const { page } = view();
    expect(page.pickableDisabled).toBe(false);
    expect(page.pickableMeta).toBe(SELF_ASSIGNABLE_SWITCH_DESCRIPTION);
    expect(view({}, { isOffline: true }).page.pickableDisabled).toBe(true);
  });

  it("can still be turned off once it is on", () => {
    const { page } = view({ self_assignable: true });
    expect(page.pickableDisabled).toBe(false);
  });
});
