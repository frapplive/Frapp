import { describe, expect, it } from "vitest";
import { ROLE_COLOR_PALETTE, roleColor } from "./role-colors";
import {
  chapterRoleHues,
  huesAfterRoles,
  ROLE_HUE_ORDER,
  roleHues,
  rolesInHueOrder,
} from "./role-hues";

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
  const tiers = [
    { id: "low", position: 2 },
    { id: "top", position: 1 },
  ];

  it("takes the Roles list's order: tiers, then outside, then Non-chapter business", () => {
    const sorted = rolesInHueOrder(
      [
        {
          id: "pick",
          name: "Intramurals",
          display_order: 1,
          self_assignable: true,
        },
        { id: "out", name: "Advisor", display_order: 1, tier_id: null },
        { id: "low1", name: "Chair", display_order: 2, tier_id: "low" },
        { id: "top2", name: "VP", display_order: 9, tier_id: "top" },
        { id: "top1", name: "President", display_order: 3, tier_id: "top" },
        { id: "gone", name: "Orphan", display_order: 0, tier_id: "missing" },
      ],
      tiers,
    );
    expect(sorted.map((role) => role.id)).toEqual([
      "top1",
      "top2",
      "low1",
      "gone",
      "out",
      "pick",
    ]);
  });

  it("breaks a tie by code point, not by the reader's locale", () => {
    const sorted = rolesInHueOrder(
      [
        { id: "z", name: "Zeta", display_order: 0 },
        { id: "a", name: "\u00c4b", display_order: 0 },
        { id: "b", name: "Beta", display_order: 0 },
      ],
      [],
    );
    // "Ä" (U+00C4) sorts after "Z" by code point, whatever the locale.
    expect(sorted.map((role) => role.id)).toEqual(["b", "z", "a"]);
  });
});

describe("chapterRoleHues", () => {
  const tiers = [
    { id: "t1", position: 1 },
    { id: "t2", position: 2 },
  ];
  const role = (
    id: string,
    tier_id: string | null,
    display_order: number,
    extra: Record<string, unknown> = {},
  ) => ({ id, name: id, tier_id, display_order, color: null, ...extra });

  it("keeps neighbours in one tier apart even when display_order interleaves tiers", () => {
    // Created over time across tiers, so their orders interleave.
    const roles = [
      role("a", "t1", 1),
      role("x", "t2", 2),
      role("y", "t2", 3),
      role("b", "t1", 4),
    ];
    const hues = chapterRoleHues(roles, tiers);
    // On screen tier t1 lists a then b, and they take the first two hues.
    expect(hues.get("a")).toBe(roleColor("orange"));
    expect(hues.get("b")).toBe(roleColor("sky"));
  });

  it("never gives two roles side by side in a list one hue, past the palette", () => {
    const roles = Array.from({ length: 23 }, (_, index) =>
      role(`r${index}`, index % 2 === 0 ? "t1" : "t2", index),
    );
    const hues = chapterRoleHues(roles, tiers);
    for (const tier of ["t1", "t2"]) {
      const shown = roles.filter((r) => r.tier_id === tier);
      for (let index = 1; index < shown.length; index += 1) {
        expect(hues.get(shown[index]!.id)).not.toBe(
          hues.get(shown[index - 1]!.id),
        );
      }
    }
  });

  it("gives the Everyone role no derived hue, even with a stored one that doesn't paint", () => {
    for (const color of [null, "", "#FF0000", "blue"]) {
      const hues = chapterRoleHues(
        [
          role("everyone", "t1", 0, { system_key: "EVERYONE", color }),
          role("a", "t1", 1),
        ],
        tiers,
      );
      expect(hues.has("everyone")).toBe(false);
      expect(hues.get("a")).toBe(roleColor("orange"));
    }
  });

  it("keeps an Everyone colour that paints", () => {
    const hues = chapterRoleHues(
      [role("everyone", "t1", 0, { system_key: "EVERYONE", color: "#5CC8F0" })],
      tiers,
    );
    expect(hues.get("everyone")).toBe("#5CC8F0");
  });
});

describe("huesAfterRoles", () => {
  it("gives tiers and groups hues no role wears, without moving a role's", () => {
    const roleMap = new Map([
      ["r1", roleColor("orange")],
      ["r2", roleColor("sky")],
    ]);
    const rows = huesAfterRoles(roleMap, [
      { id: "g1", color: roleColor("orange") },
      { id: "t1", color: null },
    ]);
    // A group's stored colour is kept, even when a role wears it too.
    expect(rows.get("g1")).toBe(roleColor("orange"));
    expect(rows.get("t1")).toBe(roleColor("violet"));
    expect(rows.has("r1")).toBe(false);
  });
});
