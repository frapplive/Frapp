import { describe, expect, it } from "vitest";
import {
  displayNameOrNull,
  memberFallbackLabel,
  memberLabel,
  UNKNOWN_MEMBER_LABEL,
} from "./member-label";

const ID = "2f4a1c9e-0000-4000-8000-000000000000";

describe("displayNameOrNull", () => {
  it("trims a name and treats empty, spaces and non-strings as no name", () => {
    expect(displayNameOrNull("  Ada  ")).toBe("Ada");
    expect(displayNameOrNull("")).toBeNull();
    expect(displayNameOrNull("   ")).toBeNull();
    expect(displayNameOrNull(null)).toBeNull();
    expect(displayNameOrNull(undefined)).toBeNull();
  });
});

describe("memberLabel", () => {
  it("names a member by their trimmed name", () => {
    expect(memberLabel(" Ada Lovelace ", ID)).toBe("Ada Lovelace");
  });

  it("names an unnamed member by the first six characters of their id", () => {
    expect(memberLabel("", ID)).toBe("Member 2f4a1c");
    expect(memberLabel("  ", ID)).toBe("Member 2f4a1c");
    expect(memberLabel(undefined, ID)).toBe("Member 2f4a1c");
    expect(memberFallbackLabel(ID)).toBe("Member 2f4a1c");
  });

  it("falls back to Unknown member with neither a name nor an id", () => {
    expect(memberLabel("", "")).toBe(UNKNOWN_MEMBER_LABEL);
    expect(memberLabel(null, 42)).toBe("Unknown member");
  });
});
