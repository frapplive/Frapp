import { describe, expect, it } from "vitest";
import {
  mentionRoleLine,
  peopleCountLabel,
  roleAbilitiesLine,
} from "./role-summary";

const EVERYONE = ["members:view", "rush:view", "rush:vote"];

describe("roleAbilitiesLine", () => {
  it("names the President's role as everything", () => {
    expect(roleAbilitiesLine(["*"], EVERYONE)).toBe("Can do everything");
  });

  it("says a role adds nothing when it holds only what everyone does", () => {
    expect(roleAbilitiesLine([...EVERYONE], EVERYONE)).toBe(
      "No extra permissions",
    );
    expect(roleAbilitiesLine([], EVERYONE)).toBe("No extra permissions");
  });

  it("names the areas it manages in the catalog's order", () => {
    expect(
      roleAbilitiesLine(
        ["tasks:manage", "events:create", "members:invite", ...EVERYONE],
        EVERYONE,
      ),
    ).toBe("Manages members, events and tasks");
  });

  it("folds past three areas", () => {
    expect(
      roleAbilitiesLine(
        [
          "roles:manage",
          "members:invite",
          "channels:create",
          "events:create",
          "tasks:manage",
        ],
        EVERYONE,
      ),
    ).toBe("Manages chapter settings, members, chat and 2 more");
  });

  it("says sees for a role that only reads", () => {
    expect(
      roleAbilitiesLine(["points:view_all", "billing:view"], EVERYONE),
    ).toBe("Sees points and billing");
  });

  it("says sees for council's view-only recruitment permissions", () => {
    expect(
      roleAbilitiesLine(
        ["council:pnm_group_view", "council:recruitment_view"],
        EVERYONE,
      ),
    ).toBe("Sees council recruitment");
  });

  it("leaves out AI switches, retired, hidden and unknown permissions", () => {
    expect(
      roleAbilitiesLine(
        ["ai:use", "announcements:post", "fines:waive", "polls:create"],
        EVERYONE,
        (permission) => permission === "polls:create",
      ),
    ).toBe("No extra permissions");
  });
});

describe("peopleCountLabel", () => {
  it("counts people", () => {
    expect(peopleCountLabel(0)).toBe("No one");
    expect(peopleCountLabel(1)).toBe("1 person");
    expect(peopleCountLabel(4)).toBe("4 people");
  });
});

describe("mentionRoleLine", () => {
  it("names a role's tier and who it notifies", () => {
    expect(
      mentionRoleLine({
        name: "Secretary",
        kind: "role",
        tier: "Officers",
        member_count: 1,
      }),
    ).toBe("Officers · 1 person");
  });

  it("says Role for a role outside the tiers", () => {
    expect(
      mentionRoleLine({ name: "Committee", kind: "role", member_count: 4 }),
    ).toBe("Role · 4 people");
  });

  it("names a tier and a group by kind", () => {
    expect(
      mentionRoleLine({ name: "Brothers", kind: "tier", member_count: 30 }),
    ).toBe("Tier · 30 people");
    expect(
      mentionRoleLine({
        name: "Fall 2026",
        kind: "group",
        group_kind: "pledge_class",
        member_count: 6,
      }),
    ).toBe("Pledge class · 6 people");
  });

  it("keeps @everyone and @here saying who they reach", () => {
    expect(mentionRoleLine({ name: "everyone", member_count: 40 })).toBe(
      "Notifies the whole channel",
    );
    expect(mentionRoleLine({ name: "here" })).toBe("Notifies who's online");
  });

  it("reads as the kind alone from an API with no count", () => {
    expect(mentionRoleLine({ name: "Committee", kind: "role" })).toBe("Role");
  });
});
