import { describe, expect, it } from "vitest";
import {
  firstNameOf,
  nameParts,
  namePartsTooLong,
  preferredFirstName,
} from "./name-parts";

describe("nameParts", () => {
  it("returns the stored parts when the account has them", () => {
    expect(
      nameParts({
        display_name: "Martin Van Buren",
        first_name: "Martin",
        last_name: "Van Buren",
      }),
    ).toEqual({ first: "Martin", last: "Van Buren" });
  });

  it("splits the name on its last word when neither part is stored", () => {
    expect(nameParts({ display_name: "  Martin  Van Buren " })).toEqual({
      first: "Martin Van",
      last: "Buren",
    });
  });

  it("takes a one-word name as a first name only", () => {
    expect(nameParts({ display_name: "Cher" })).toEqual({
      first: "Cher",
      last: "",
    });
  });

  it("gives blanks for no name", () => {
    expect(nameParts(null)).toEqual({ first: "", last: "" });
  });
});

describe("namePartsTooLong", () => {
  it("counts the parts joined by one space", () => {
    expect(namePartsTooLong("a".repeat(50), "b".repeat(49))).toBe(false);
    expect(namePartsTooLong("a".repeat(50), "b".repeat(50))).toBe(true);
  });
});

describe("firstNameOf", () => {
  it("is the first word of a name, or null for none", () => {
    expect(firstNameOf("Jordan Reyes")).toBe("Jordan");
    expect(firstNameOf("  Marcus H. ")).toBe("Marcus");
    expect(firstNameOf("Cher")).toBe("Cher");
    expect(firstNameOf("  ")).toBeNull();
    expect(firstNameOf(null)).toBeNull();
    expect(firstNameOf(undefined)).toBeNull();
  });
});

describe("preferredFirstName", () => {
  it("is the preferred name, else the first name, else null", () => {
    expect(
      preferredFirstName({ preferred_name: " Leo ", first_name: "Leonard" }),
    ).toBe("Leo");
    expect(
      preferredFirstName({ preferred_name: "  ", first_name: " Leonard " }),
    ).toBe("Leonard");
    expect(preferredFirstName({ preferred_name: null, first_name: "" })).toBe(
      null,
    );
    expect(preferredFirstName(null)).toBeNull();
  });
});
