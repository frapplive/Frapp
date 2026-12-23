import { describe, expect, it } from "vitest";
import {
  COUNCIL_PROFILES,
  COUNCIL_TYPES,
  councilPackKeys,
  defaultCouncilName,
  defaultRecruitmentModel,
  isCouncilType,
  keysForRecruitmentModel,
  pickableCouncilTitles,
} from "./council";
import {
  COUNCIL_SHARED_PERMISSIONS,
  permissionDefinition,
} from "./permission-registry";

describe("council profiles", () => {
  it.each(COUNCIL_TYPES)(
    "%s seeds one Council admin, one MEMBER floor and one Everyone",
    (type) => {
      const { roles, tiers } = COUNCIL_PROFILES[type];
      const keys = roles.map((role) => role.systemKey);
      expect(keys.filter((key) => key === "PRESIDENT")).toHaveLength(1);
      expect(keys.filter((key) => key === "MEMBER")).toHaveLength(1);
      expect(keys.filter((key) => key === "EVERYONE")).toHaveLength(1);
      // The admin holds the wildcard; no other seeded role does.
      for (const role of roles) {
        expect(role.extraPermissions.includes("*")).toBe(
          role.systemKey === "PRESIDENT",
        );
        if (role.tier !== null) expect(tiers[role.tier]).toBeDefined();
      }
      // Every tier carries the member floor (`rbac.md` § Role Lifecycle).
      for (const tier of tiers) {
        expect(tier.permissions).toContain("members:view");
      }
    },
  );

  it.each(COUNCIL_TYPES)(
    "%s seeds only council keys and the chapter keys a council shares",
    (type) => {
      for (const key of councilPackKeys(type)) {
        const known = permissionDefinition(key);
        expect(
          known?.scope === "council" || COUNCIL_SHARED_PERMISSIONS.has(key),
        ).toBe(true);
      }
    },
  );

  it("drops every council-recruitment key under the none model", () => {
    const keys = ["council:announce", "council:recruitment_view"];
    expect(keysForRecruitmentModel(keys, "none")).toEqual(["council:announce"]);
    expect(keysForRecruitmentModel(keys, "open_bidding")).toEqual(keys);
  });

  // The list names who is talking to which chapter, and a council's officers
  // are in those chapters (#8788).
  it("opens the recruitment list to the President and the VP Recruitment, never a whole tier", () => {
    for (const profile of Object.values(COUNCIL_PROFILES)) {
      for (const tier of profile.tiers) {
        expect(tier.permissions).not.toContain("council:recruitment_view");
      }
      const readers = profile.roles
        .filter((r) => r.extraPermissions.includes("council:recruitment_view"))
        .map((r) => r.name);
      expect(["President", "VP Recruitment"]).toEqual(
        expect.arrayContaining(readers),
      );
      expect(readers).toContain("President");
    }
  });

  it("defaults each type to the model council-types.md gives it", () => {
    expect(defaultRecruitmentModel("ifc")).toBe("open_bidding");
    expect(defaultRecruitmentModel("panhellenic")).toBe("formal");
    expect(defaultRecruitmentModel("nphc")).toBe("none");
    expect(defaultRecruitmentModel("mgc")).toBe("none");
    expect(defaultRecruitmentModel("other")).toBe("none");
  });

  it("offers titles, never the Council admin or Everyone", () => {
    expect(pickableCouncilTitles("ifc").map((t) => t.name)).toEqual([
      "President",
      "VP Recruitment",
      "VP Judicial",
      "Treasurer",
      "Secretary",
      "Delegate",
    ]);
  });

  it("names a council from its school and type", () => {
    expect(defaultCouncilName("ifc", "RPI")).toBe("RPI IFC");
    expect(isCouncilType("ifc")).toBe(true);
    expect(isCouncilType("council")).toBe(false);
  });
});
