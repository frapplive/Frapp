import { describe, expect, it } from "vitest";
import { DISPLAY_NAME_MAX_LENGTH } from "@repo/validation";
import {
  profileSaveBody,
  profileSaveProblem,
  type ProfileFields,
} from "./profile-save-body";

const SAVED: ProfileFields = {
  display_name: "Ann Lee",
  phone: "(518) 555-0142",
  major: "Economics",
  bio: "Rush chair.",
  graduation_year: 2027,
  current_city: null,
  current_company: null,
  birthday_month: 3,
  birthday_day: 4,
  birthday_year: 2004,
  birthday_visibility: "nobody",
};

describe("profileSaveBody", () => {
  it("sends changed pronouns trimmed, and a cleared one blank (#6780)", () => {
    expect(profileSaveBody(SAVED, { ...SAVED, pronouns: " she/her " })).toEqual(
      { pronouns: "she/her" },
    );
    const set = { ...SAVED, pronouns: "she/her" };
    expect(profileSaveBody(set, { ...set, pronouns: "" })).toEqual({
      pronouns: "",
    });
  });

  it("sends first and last name together when either changes (2026-12-07)", () => {
    const named = { ...SAVED, first_name: "Ann", last_name: "Lee" };
    expect(profileSaveBody(named, { ...named, last_name: " Li " })).toEqual({
      first_name: "Ann",
      last_name: "Li",
    });
    expect(profileSaveBody(named, { ...named, last_name: "" })).toEqual({
      first_name: "Ann",
      last_name: null,
    });
    expect(profileSaveBody(named, { ...named, first_name: " Ann " })).toEqual(
      {},
    );
    // A form that doesn't edit the name never sends it.
    expect(profileSaveBody(named, { major: "Economics" })).not.toHaveProperty(
      "first_name",
    );
  });

  it("refuses a cleared first name on the name field (2026-12-07)", () => {
    const named = { ...SAVED, first_name: "Ann", last_name: "Lee" };
    const draft = { ...named, first_name: "  " };
    expect(profileSaveProblem(profileSaveBody(named, draft), draft)).toEqual({
      field: "displayName",
    });
  });

  it("sends nothing when nothing changed", () => {
    expect(profileSaveBody(SAVED, { ...SAVED })).toEqual({});
  });

  // A name copied from a sign-in provider before the 100-character limit, or
  // a bio from before its cap, must not refuse an unrelated edit.
  it("leaves out a stored value past today's limit when only the phone changed", () => {
    const longName = "N".repeat(DISPLAY_NAME_MAX_LENGTH + 20);
    const saved = { ...SAVED, display_name: longName };
    expect(profileSaveBody(saved, { ...saved, phone: "518 555 0199" })).toEqual(
      { phone: "+15185550199" },
    );
  });

  // #5798: the field shows the stored number formatted; that is no change.
  it("sends no phone when only its formatting differs from what is stored", () => {
    const saved = { ...SAVED, phone: "+15185550142" };
    expect(
      profileSaveBody(saved, { ...saved, phone: "(518) 555-0142" }),
    ).toEqual({});
  });

  it("sends a changed field trimmed, and a stray space is no change", () => {
    expect(
      profileSaveBody(SAVED, {
        ...SAVED,
        display_name: " Ann Lee ",
        major: "  Economics and Math ",
      }),
    ).toEqual({ major: "Economics and Math" });
  });

  it("clears a text field with an empty string and the year with null", () => {
    expect(
      profileSaveBody(SAVED, { ...SAVED, bio: "", graduation_year: null }),
    ).toEqual({ bio: "", graduation_year: null });
  });

  it("reads an unset field and an empty one as the same", () => {
    expect(profileSaveBody(SAVED, { ...SAVED, current_city: "" })).toEqual({});
  });

  it("sends the whole birthday when only who can see it changed", () => {
    expect(
      profileSaveBody(SAVED, { ...SAVED, birthday_visibility: "chapter" }),
    ).toEqual({
      birthday_month: 3,
      birthday_day: 4,
      birthday_year: 2004,
      birthday_visibility: "chapter",
    });
  });

  it("drops the year with the month when the birthday is cleared", () => {
    expect(
      profileSaveBody(SAVED, {
        ...SAVED,
        birthday_month: null,
        birthday_day: null,
      }),
    ).toEqual({
      birthday_month: null,
      birthday_day: null,
      birthday_year: null,
      birthday_visibility: "nobody",
    });
  });
});

describe("profileSaveProblem — the name (#3392)", () => {
  it("refuses a cleared name, blank or only spaces", () => {
    for (const typed of ["", "   "]) {
      const draft = { ...SAVED, display_name: typed };
      expect(profileSaveProblem(profileSaveBody(SAVED, draft), draft)).toEqual({
        field: "displayName",
      });
    }
  });

  it("refuses first and last names that join longer than a name may be (2026-12-07)", () => {
    const draft = {
      ...SAVED,
      first_name: "a".repeat(60),
      last_name: "b".repeat(60),
    };
    expect(profileSaveProblem(profileSaveBody(SAVED, draft), draft)).toEqual({
      field: "nameTooLong",
    });
  });

  it("doesn't block a save over a name that was never set", () => {
    const unnamed = { ...SAVED, display_name: "" };
    const draft = { ...unnamed, major: "History" };
    expect(
      profileSaveProblem(profileSaveBody(unnamed, draft), draft),
    ).toBeNull();
  });
});
