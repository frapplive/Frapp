import { describe, expect, it } from "vitest";
import {
  offeredName,
  owesRealName,
  REAL_NAME_COPY,
  realNamePartLine,
  realNamePartProblem,
  realNameReady,
  realNameStart,
  tidyNamePart,
} from "./real-name";

/** Setup's real first and last name (#8209). People are made up. */
describe("realNamePartProblem", () => {
  it("takes real names from any language, with their joiners", () => {
    for (const part of [
      "Jordan",
      "Mary-Kate",
      "O'Neil",
      "O\u2019Neil",
      "St. John",
      "de la Cruz",
      "José",
      "Nguyễn",
      "Zoë",
      "李",
      "McDonald",
    ]) {
      expect(realNamePartProblem(part)).toBeNull();
    }
  });

  it("refuses digits, emoji, symbols and links", () => {
    for (const part of ["jreyes2027", "Jordan 🔥", "J@rdan", "jordan.com/x"]) {
      expect(realNamePartProblem(part)).toBe("not-a-name");
    }
  });

  it("needs a letter, so joiners alone are no name", () => {
    expect(realNamePartProblem("-")).toBe("not-a-name");
    expect(realNamePartProblem(" . ")).toBe("not-a-name");
  });

  it("calls an empty part missing", () => {
    expect(realNamePartProblem("")).toBe("missing");
    expect(realNamePartProblem("   ")).toBe("missing");
    expect(realNamePartProblem(null)).toBe("missing");
  });

  it("calls a part past the name's cap too long", () => {
    expect(realNamePartProblem("a".repeat(101))).toBe("too-long");
  });
});

describe("tidyNamePart", () => {
  it("trims and makes each run of spaces one, keeping capitals", () => {
    expect(tidyNamePart("  van   der  Berg ")).toBe("van der Berg");
  });
});

describe("realNamePartLine", () => {
  it("says what's wrong, and nothing for an empty box", () => {
    expect(realNamePartLine("not-a-name")).toBe(REAL_NAME_COPY.notAName);
    expect(realNamePartLine("too-long")).toBe(REAL_NAME_COPY.tooLong);
    expect(realNamePartLine("missing")).toBeNull();
    expect(realNamePartLine(null)).toBeNull();
  });
});

describe("realNameReady", () => {
  it("needs both parts to be names", () => {
    expect(realNameReady({ first: "Jordan", last: "Reyes" })).toBe(true);
    expect(realNameReady({ first: "Jordan", last: "" })).toBe(false);
    expect(realNameReady({ first: "", last: "Reyes" })).toBe(false);
    expect(realNameReady({ first: "Jordan", last: "R3yes" })).toBe(false);
  });

  it("holds two parts that join past the name's cap", () => {
    expect(realNameReady({ first: "a".repeat(60), last: "b".repeat(60) })).toBe(
      false,
    );
  });
});

describe("realNameStart", () => {
  it("shows a confirmed name as it is stored", () => {
    expect(
      realNameStart({
        display_name: "Jordan Reyes",
        first_name: "Jordan",
        last_name: "Reyes",
        name_confirmed_at: "2026-12-17T00:00:00Z",
      }),
    ).toEqual({ first: "Jordan", last: "Reyes" });
  });

  it("fills a real sign-in name, split at the last word when it came whole", () => {
    expect(
      realNameStart({ display_name: "Mary Kate Olsen", name_confirmed_at: null }),
    ).toEqual({ first: "Mary Kate", last: "Olsen" });
  });

  it("starts empty over a stand-in, or offers a name from elsewhere", () => {
    const me = {
      display_name: "jreyes2027",
      email: "jreyes2027@example.com",
      name_confirmed_at: null,
    };
    expect(realNameStart(me)).toEqual({ first: "", last: "" });
    expect(realNameStart(me, { first: " Leo ", last: "Park" })).toEqual({
      first: "Leo",
      last: "Park",
    });
    expect(realNameStart({ ...me, display_name: "Member" })).toEqual({
      first: "",
      last: "",
    });
  });

  it("keeps the account's own name over one from elsewhere", () => {
    expect(
      realNameStart(
        { display_name: "Jordan Reyes", name_confirmed_at: null },
        { first: "Leo", last: "Park" },
      ),
    ).toEqual({ first: "Jordan", last: "Reyes" });
  });
});

describe("offeredName", () => {
  it("takes a rush sign-up's parts, or nothing when it has none", () => {
    expect(offeredName({ first_name: " Leo ", last_name: "Park" })).toEqual({
      first: "Leo",
      last: "Park",
    });
    expect(offeredName({ first_name: "", last_name: null })).toBeNull();
    expect(offeredName(null)).toBeNull();
  });
});

describe("owesRealName", () => {
  it("owes it only on an answer that says it was never confirmed", () => {
    expect(owesRealName({ name_confirmed_at: null })).toBe(true);
    expect(owesRealName({ name_confirmed_at: "2026-12-17T00:00:00Z" })).toBe(
      false,
    );
    // An API from before the field sends no one back.
    expect(owesRealName({})).toBe(false);
    expect(owesRealName(undefined)).toBe(false);
  });
});
