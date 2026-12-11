import { describe, expect, it } from "vitest";
import {
  asNewRole,
  PILE_LIMIT,
  pileRowsShown,
  problemsByRole,
  readsLabel,
  roleCounts,
  rolePiles,
} from "./role-piles";

describe("rolePiles (#2818)", () => {
  it("sorts by starting match, then by private channels read, most first", () => {
    const piles = rolePiles(
      [
        { roleId: "r1", roleName: "Gym" },
        { roleId: "r2", roleName: "Cabinet" },
        { roleId: "r3", roleName: "Recording Secretary" },
        { roleId: "r4", roleName: "Mod Assist" },
      ],
      new Map([
        ["r2", 14],
        ["r3", 8],
        ["r4", 31],
      ]),
      { r3: "close" },
    );
    expect(piles.access.map((role) => role.roleId)).toEqual(["r4", "r2"]);
    expect(piles.matched.map((role) => role.roleId)).toEqual(["r3"]);
    expect(piles.none.map((role) => role.roleId)).toEqual(["r1"]);
  });
});

describe("the role step's helpers", () => {
  it("counts each answer, an unanswered role as skipped", () => {
    expect(
      roleCounts(
        [
          { roleId: "a", roleName: "A" },
          { roleId: "b", roleName: "B" },
          { roleId: "c", roleName: "C" },
        ],
        {
          a: { action: "existing", roleId: "x" },
          b: { action: "new", name: "B" },
        },
      ),
    ).toEqual({ existing: 1, new: 1, ignore: 1 });
  });

  it("shows the first rows of a pile, and any with a problem past them", () => {
    const roles = Array.from({ length: PILE_LIMIT + 5 }, (_, index) => ({
      roleId: `r${index}`,
      roleName: `Role ${index}`,
    }));
    const problems = problemsByRole([{ roleId: "r19", message: "Too long." }]);
    const shown = pileRowsShown(roles, problems, false);
    expect(shown).toHaveLength(PILE_LIMIT + 1);
    expect(shown.at(-1)?.roleId).toBe("r19");
    expect(pileRowsShown(roles, problems, true)).toHaveLength(PILE_LIMIT + 5);
  });

  it("keeps a new role's given name, else takes the Discord one", () => {
    const role = { roleId: "r1", roleName: " Rush " };
    expect(asNewRole(role, { action: "ignore" })).toEqual({
      action: "new",
      name: "Rush",
    });
    expect(asNewRole(role, { action: "new", name: "Recruitment" })).toEqual({
      action: "new",
      name: "Recruitment",
    });
  });

  it("says how many private channels a role could read", () => {
    expect(readsLabel(0)).toBe("Could read no private channel");
    expect(readsLabel(1)).toBe("Could read 1 private channel");
    expect(readsLabel(3)).toBe("Could read 3 private channels");
  });
});
