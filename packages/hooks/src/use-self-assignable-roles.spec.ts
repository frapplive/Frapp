import { describe, expect, it } from "vitest";
import { selectPickableRoles } from "./use-self-assignable-roles";

describe("selectPickableRoles (#4958)", () => {
  const row = (
    id: string,
    name: string,
    self_assignable: boolean,
    tier_id: string | null = null,
  ) => ({
    id,
    name,
    permissions: [],
    is_system: false,
    system_key: null as string | null,
    tier_id,
    self_assignable,
  });

  it("lists marked roles by name, each saying whether the viewer holds it", () => {
    const roles = selectPickableRoles(
      [
        row("r-study", "Study group", true),
        row("r-chair", "Social chair", false, "tier-1"),
        row("r-im", "Intramurals", true),
      ],
      ["R-IM", "r-chair"],
    );
    expect(roles.map((r) => [r.name, r.held, r.joinable])).toEqual([
      ["Intramurals", true, true],
      ["Study group", false, true],
    ]);
  });

  it("leaves out every unmarked role, held or not (#5650)", () => {
    // The API lets a member leave only a marked role: one an officer gave,
    // or has stopped offering, stays until an officer takes it off.
    const roles = selectPickableRoles(
      [
        row("r-im", "Intramurals", false),
        row("r-chess", "Chess", false),
        row("r-chair", "Social chair", false, "tier-1"),
        { ...row("r-member", "Member", false), system_key: "MEMBER" },
      ],
      ["r-im", "r-chair", "r-member"],
    );
    expect(roles).toEqual([]);
  });

  describe("someone a role of theirs leaves out of events (#8816)", () => {
    const base = (id: string, system_key: string, included: boolean) => ({
      ...row(id, id, false),
      system_key,
      included_in_events: included,
    });
    const chapter = [
      base("r-member", "MEMBER", true),
      base("r-alum", "ALUMNI", false),
      { ...row("r-advisor", "Advisors", false), included_in_events: false },
      { ...row("r-tutor", "Tutors", false), included_in_tasks: false },
      row("r-im", "Intramurals", true),
      row("r-vg", "Games", true),
      row("r-chess", "Chess", false),
    ];
    const picks = (held: string[]) =>
      selectPickableRoles(chapter, held).map((r) => [
        r.name,
        r.held,
        r.joinable,
      ]);

    it("offers an alum nothing to join, but lets them leave a marked role they hold", () => {
      // The API refuses their join, not their leave of a marked role.
      expect(picks(["r-alum", "r-vg", "r-chess"])).toEqual([
        ["Games", true, false],
      ]);
    });

    it("does the same for any role with Events off, and only Events", () => {
      expect(picks(["r-member", "R-ADVISOR", "r-vg"])).toEqual([
        ["Games", true, false],
      ]);
      expect(picks(["r-member", "r-tutor"])).toEqual([
        ["Games", false, true],
        ["Intramurals", false, true],
      ]);
    });

    it("still lets a member with no base role pick, as the API does", () => {
      expect(picks([])).toEqual([
        ["Games", false, true],
        ["Intramurals", false, true],
      ]);
    });
  });

  it("reads a missing flag or payload as nothing to pick", () => {
    expect(selectPickableRoles([{ id: "a", name: "A" }], [])).toEqual([]);
    expect(selectPickableRoles(undefined, undefined)).toEqual([]);
  });
});
