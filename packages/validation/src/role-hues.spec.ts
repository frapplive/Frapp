import { describe, expect, it } from "vitest";
import { ROLE_COLOR_PALETTE, roleColor } from "./role-colors";
import { ROLE_HUE_ORDER, roleHues, rolesInHueOrder } from "./role-hues";

const rows = (count: number, colors: Record<number, string> = {}) =>
  Array.from({ length: count }, (_, index) => ({
    id: `r${index}`,
    color: colors[index] ?? null,
  }));

describe("ROLE_HUE_ORDER", () => {
  it("is the whole palette, each hue once", () => {
    expect([...ROLE_HUE_ORDER].sort()).toEqual(
      ROLE_COLOR_PALETTE.map((swatch) => swatch.key).sort(),
    );
  });

  it("keeps the look-alike pairs at least three steps apart", () => {
    const at = (key: (typeof ROLE_HUE_ORDER)[number]) =>
      ROLE_HUE_ORDER.indexOf(key);
    for (const [a, b] of [
      ["rose", "violet"],
      ["sky", "periwinkle"],
      ["sand", "slate"],
      ["teal", "green"],
    ] as const) {
      expect(Math.abs(at(a) - at(b))).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("roleHues", () => {
  it("gives roles with no color the order's hues, none shared", () => {
    const hues = roleHues(rows(10));
    expect([...hues.values()]).toEqual(ROLE_HUE_ORDER.map(roleColor));
  });

  it("keeps a picked color and skips it for the rest", () => {
    const hues = roleHues(rows(3, { 1: roleColor("orange") }));
    expect(hues.get("r0")).toBe(roleColor("sky"));
    expect(hues.get("r1")).toBe(roleColor("orange"));
    expect(hues.get("r2")).toBe(roleColor("violet"));
  });

  it("keeps a custom stored color, matched case-insensitively", () => {
    const hues = roleHues(rows(2, { 0: "#f2994a" }));
    expect(hues.get("r0")).toBe("#F2994A");
    expect(hues.get("r1")).toBe(roleColor("sky"));
  });

  it("ignores a stored value no client paints", () => {
    const hues = roleHues(rows(1, { 0: "red" }));
    expect(hues.get("r0")).toBe(roleColor("orange"));
  });

  it("never gives neighbours one hue past the palette", () => {
    for (const count of [11, 15, 23, 40]) {
      const list = rows(count);
      const hues = roleHues(list);
      for (let index = 1; index < count; index += 1) {
        expect(hues.get(`r${index}`)).not.toBe(hues.get(`r${index - 1}`));
      }
    }
  });

  it("steers a repeat off a stored neighbour", () => {
    // Ten picked, so every hue is taken; the eleventh sits between Orange
    // and Sky and must take neither.
    const picked: Record<number, string> = {};
    ROLE_HUE_ORDER.forEach((key, index) => {
      picked[index === 0 ? 0 : index + 1] = roleColor(key);
    });
    const hues = roleHues(rows(11, picked));
    expect(hues.get("r1")).not.toBe(roleColor("orange"));
    expect(hues.get("r1")).not.toBe(roleColor("sky"));
  });

  it("gives a role the same hue with or without tiers after it", () => {
    const roles = rows(4, { 2: roleColor("lime") });
    const alone = roleHues(roles);
    const withTiers = roleHues([...roles, { id: "t1" }, { id: "t2" }]);
    for (const role of roles) {
      expect(withTiers.get(role.id)).toBe(alone.get(role.id));
    }
    expect(withTiers.get("t1")).not.toBe(withTiers.get("r3"));
  });
});

describe("rolesInHueOrder", () => {
  it("sorts by list order, then name", () => {
    const sorted = rolesInHueOrder([
      { id: "b", name: "Beta", display_order: 2 },
      { id: "z", name: "Zeta", display_order: 1 },
      { id: "a", name: "Alpha", display_order: 2 },
    ]);
    expect(sorted.map((role) => role.id)).toEqual(["z", "a", "b"]);
  });
});
