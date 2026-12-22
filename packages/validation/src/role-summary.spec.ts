import { describe, expect, it } from "vitest";
import { peopleCountLabel, roleAbilitiesLine } from "./role-summary";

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
