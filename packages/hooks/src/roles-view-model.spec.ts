import { describe, expect, it, vi } from "vitest";
import {
  permissionSwitchRow,
  rolesMenu,
  rolesViewState,
  type RolesMenuItem,
} from "./roles-view-model";

const onSelect = vi.fn();
const entry = (kind: "moveUp" | "moveDown" | "delete"): RolesMenuItem => ({
  kind,
  label: kind,
  disabled: false,
  onSelect,
});

const query = (data: unknown, { pending = false, error = false } = {}) =>
  ({ data, isPending: pending, isError: error }) as never;

/** The logic under web's and the phone's Roles and permissions views (3F5, #7447). */
describe("roles view model", () => {
  it("puts a separator in the ⋯ only between the steps and Delete", () => {
    expect(rolesMenu([entry("moveUp")], [entry("delete")])).toEqual([
      entry("moveUp"),
      "separator",
      entry("delete"),
    ]);
    expect(rolesMenu([], [entry("delete")])).toEqual([entry("delete")]);
    expect(rolesMenu([entry("moveDown")], [])).toEqual([entry("moveDown")]);
  });

  it("says why a switch is locked on its row, unless the whole view is", () => {
    const base = {
      isOn: (permission: string) => permission === "events:create",
      lockedReason: null,
      rowLockedReason: () => "Your own role does not have this",
      pendingPermission: null,
      disabled: false,
    };
    expect(permissionSwitchRow(base, "events:create")).toEqual({
      on: true,
      reason: "Your own role does not have this",
      meta: "Locked · Your own role does not have this",
      disabled: true,
    });
    expect(
      permissionSwitchRow(
        { ...base, lockedReason: "Your role can't change permissions." },
        "events:create",
      ),
    ).toMatchObject({ reason: null, meta: undefined, disabled: true });
    expect(
      permissionSwitchRow(
        { ...base, rowLockedReason: () => null, pendingPermission: "x" },
        "x",
      ),
    ).toMatchObject({ on: false, disabled: true });
  });

  it("reads a view as loading, failed, gone or ready", () => {
    const ok = { rolesQuery: query([]), tiersQuery: query([]) };
    expect(
      rolesViewState(
        { ...ok, tiersQuery: query(undefined, { pending: true }) },
        "roles",
        false,
      ),
    ).toBe("loading");
    expect(
      rolesViewState(
        {
          rolesQuery: query(undefined, { error: true }),
          tiersQuery: query([]),
        },
        "roles",
        true,
      ),
    ).toBe("failed");
    // The tiers failing still leaves a role page whose roles came back.
    expect(
      rolesViewState(
        {
          rolesQuery: query([]),
          tiersQuery: query(undefined, { error: true }),
        },
        "roles",
        true,
      ),
    ).toBe("ready");
    expect(rolesViewState(ok, "tiers", false)).toBe("gone");
  });
});
