import { describe, expect, it } from "vitest";
import {
  displayNameOrNull,
  memberFallbackLabel,
  memberLabel,
  UNKNOWN_MEMBER_LABEL,
} from "./member-label";

describe("memberFallbackLabel", () => {
  it("renders the first six characters of the id", () => {
    expect(memberFallbackLabel("8f14e45f-ceea-467a-9f1c-1a2b3c4d5e6f")).toBe(
      "Member 8f14e4",
    );
  });

  it("tolerates an id shorter than the truncation", () => {
    expect(memberFallbackLabel("abc")).toBe("Member abc");
  });
});

describe("memberLabel", () => {
  const id = "8f14e45f-ceea-467a-9f1c-1a2b3c4d5e6f";

  it("is the member's trimmed name when one is set", () => {
    expect(memberLabel("  Rush Chair ", id)).toBe("Rush Chair");
  });

  it("falls back to memberFallbackLabel for an empty or whitespace name", () => {
    // `display_name` is NOT NULL DEFAULT '', so '' is the real unset case,
    // and a name of spaces is as unset as an empty one.
    expect(memberLabel("", id)).toBe(memberFallbackLabel(id));
    expect(memberLabel("   ", id)).toBe(memberFallbackLabel(id));
    expect(memberLabel(null, id)).toBe(memberFallbackLabel(id));
  });

  it("reads 'Unknown member' when there is no id to fall back to", () => {
    expect(memberLabel("", undefined)).toBe("Unknown member");
    expect(memberLabel(undefined, null)).toBe("Unknown member");
  });

  it("treats a non-string name or id as absent rather than throwing", () => {
    // Hand-narrowed rows (the Find bar's search results) can carry anything.
    expect(memberLabel(42, id)).toBe(memberFallbackLabel(id));
    expect(memberLabel("", 12345)).toBe("Unknown member");
  });
});

describe("displayNameOrNull", () => {
  it("returns the name when one is set", () => {
    expect(displayNameOrNull("Alice Chen")).toBe("Alice Chen");
  });

  it("returns null for the empty name a `?? fallback` passes through", () => {
    // The whole point of the helper. `MemberProfileDto.display_name` is
    // `string` (the column is NOT NULL DEFAULT ''), so `name ?? fallback`
    // cannot fire and renders a blank label. This is the regression guard for
    // the seven `apps/web` sites that used to spell it that way.
    expect(displayNameOrNull("")).toBeNull();
  });

  it("treats a whitespace-only name as unset", () => {
    expect(displayNameOrNull("   ")).toBeNull();
  });

  it("trims a padded name rather than returning it verbatim", () => {
    expect(displayNameOrNull("  Bob Ortiz  ")).toBe("Bob Ortiz");
  });

  it("treats a non-string as unset rather than throwing on .trim()", () => {
    // Not every caller holds a contract-typed row: `/v1/search` ships no
    // response DTO, so the Find bar's member rows are nullable, and a spec can
    // hand a component a partial row. `resolveDisplayName` has always guarded
    // this; the row-shaped sibling has to as well.
    expect(displayNameOrNull(null)).toBeNull();
    expect(displayNameOrNull(undefined)).toBeNull();
  });
});

describe("UNKNOWN_MEMBER_LABEL", () => {
  it("is the words memberLabel uses with neither a name nor an id", () => {
    expect(memberLabel("", "")).toBe(UNKNOWN_MEMBER_LABEL);
  });
});
