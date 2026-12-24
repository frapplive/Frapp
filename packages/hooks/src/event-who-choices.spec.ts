import { describe, expect, it } from "vitest";
import { NO_BASE_ROLE_ENTRY } from "@repo/validation";
import {
  whoChoicesFrom,
  whoChoicesMatching,
  withNoBaseRoleChoice,
} from "./event-who-choices";

const roles = [
  { id: "r-exec", name: "Executive Board", permissions: [], is_system: false },
  { id: "r-new", name: "New Members", permissions: [], is_system: false },
];
const members = [
  { user_id: "u2", display_name: "Maya Kim" },
  { user_id: "u1", display_name: "Devin Okafor" },
  { user_id: null, display_name: "Nobody" },
];
const loaded = { rolesLoaded: true, tiersLoaded: true };

describe("the people and roles finder", () => {
  it("lists roles, then people by name", () => {
    const found = whoChoicesFrom(roles, [], members, {
      people: true,
      roles: true,
      ...loaded,
    });
    expect(found.choices.map((choice) => choice.name)).toEqual([
      "Executive Board",
      "New Members",
      "Devin Okafor",
      "Maya Kim",
    ]);
    expect(found.nameOf("person", "u2")).toBe("Maya Kim");
    expect(found.nameOf("role", "r-exec")).toBe("Executive Board");
  });

  it("lists only people for a task", () => {
    const found = whoChoicesFrom(roles, [], members, {
      people: true,
      roles: false,
      ...loaded,
    });
    expect(found.choices.every((choice) => choice.kind === "person")).toBe(
      true,
    );
  });

  it("finds by the start of any word", () => {
    const { choices } = whoChoicesFrom(roles, [], members, {
      people: true,
      roles: true,
      ...loaded,
    });
    expect(whoChoicesMatching(choices, "ki").map((c) => c.name)).toEqual([
      "Maya Kim",
    ]);
    expect(whoChoicesMatching(choices, "mem").map((c) => c.name)).toEqual([
      "New Members",
    ]);
    expect(whoChoicesMatching(choices, " ")).toHaveLength(4);
  });

  it("lists members with no base role after the roles, only while invited (#8816)", () => {
    const { choices } = whoChoicesFrom(roles, [], members, {
      people: true,
      roles: true,
      ...loaded,
    });
    expect(withNoBaseRoleChoice(choices, ["r-exec"])).toBe(choices);
    expect(
      withNoBaseRoleChoice(choices, [NO_BASE_ROLE_ENTRY]).map(
        (choice) => choice.name,
      ),
    ).toEqual([
      "Executive Board",
      "New Members",
      "No base role",
      "Devin Okafor",
      "Maya Kim",
    ]);
  });
});
