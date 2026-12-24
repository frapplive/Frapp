import { describe, expect, it } from "vitest";
import { ownStatusLine } from "./member-status";
import {
  BIRTHDAY_MONTH_OPTIONS,
  ownFacts,
  ownProfileOf,
  showsCityAndCompany,
  unsavedChangesLine,
} from "./own-profile";
import { draftFromProfile } from "./profile-draft";

const base = draftFromProfile({
  firstName: "Maya",
  lastName: "Kim",
  major: "Computer Science",
  pronouns: "she/her",
});

describe("unsavedChangesLine (R9bLeave)", () => {
  it("is null when nothing changed, a stray space included", () => {
    expect(unsavedChangesLine(base, base)).toBeNull();
    expect(
      unsavedChangesLine(base, { ...base, major: "Computer Science " }),
    ).toBeNull();
  });
  it("names one change, as the board does", () => {
    expect(unsavedChangesLine(base, { ...base, major: "Economics" })).toBe(
      "You changed your major and have not saved it.",
    );
  });
  it("names two, and counts first and last name as one", () => {
    expect(
      unsavedChangesLine(base, {
        ...base,
        firstName: "May",
        lastName: "K",
        major: "Economics",
      }),
    ).toBe("You changed your name and your major and have not saved them.");
  });
  it("says them for pronouns, and sums up past two", () => {
    expect(unsavedChangesLine(base, { ...base, pronouns: "they/them" })).toBe(
      "You changed your pronouns and have not saved them.",
    );
    expect(
      unsavedChangesLine(base, {
        ...base,
        major: "x",
        bio: "y",
        phone: "5185550100",
      }),
    ).toBe("You changed your profile and have not saved it.");
  });
});

describe("ownFacts (R9bBeside, R9bPhones)", () => {
  const words = { classWord: "Pledge class", graduatingWord: "Graduating" };
  it("keeps a missing fact's place, reading Add (null), never a zero", () => {
    const facts = ownFacts({
      profile: {},
      phoneShown: "",
      className: null,
      ...words,
    });
    expect(facts.map((fact) => [fact.key, fact.value])).toEqual([
      ["year", null],
      ["major", null],
      ["birthday", null],
      ["phone", null],
    ]);
  });
  it("draws the class without a typed number (#6529), and a birthday only you see", () => {
    const facts = ownFacts({
      profile: {
        birthdayMonth: 3,
        birthdayDay: 4,
        birthdayVisibility: "nobody",
        email: "a@b.edu",
      },
      phoneShown: "(518) 555-0117",
      className: "Fall 2025",
      ...words,
    });
    expect(facts.find((fact) => fact.key === "class")?.value).toBe("Fall 2025");
    expect(facts.find((fact) => fact.key === "birthday")).toMatchObject({
      value: "March 4",
      note: "Only you",
    });
    expect(facts.at(-1)).toMatchObject({ key: "email", value: "a@b.edu" });
  });
  it("shows no address nobody can write to, as your card does", () => {
    const email = (address: string) =>
      ownFacts({
        profile: { email: address },
        phoneShown: "",
        className: null,
        ...words,
      }).find((fact) => fact.key === "email")?.value;
    expect(email("k7q2@privaterelay.appleid.com")).toBe("Hidden by Apple");
    expect(email("abc@users.invalid")).toBeUndefined();
  });
  const now = new Date("2026-12-10T12:00:00Z");
  it("leads with company and city from the graduation year on", () => {
    const facts = ownFacts({
      profile: { graduationYear: 2026 },
      phoneShown: "",
      className: null,
      ...words,
      now,
    });
    expect(facts.slice(0, 2).map((fact) => [fact.key, fact.value])).toEqual([
      ["company", null],
      ["city", null],
    ]);
  });
  it("leaves them out for a year still ahead, unless one holds a value", () => {
    const ahead = ownFacts({
      profile: { graduationYear: 2028 },
      phoneShown: "",
      className: null,
      ...words,
      now,
    });
    expect(ahead.some((fact) => fact.key === "city")).toBe(false);
    const held = ownFacts({
      profile: { graduationYear: 2028, currentCity: "Boston" },
      phoneShown: "",
      className: null,
      ...words,
      now,
    });
    expect(held.find((fact) => fact.key === "city")?.value).toBe("Boston");
  });
});

describe("showsCityAndCompany (spec/behavior/members.md § Profiles)", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  it("reads the saved year, or the one typed", () => {
    expect(showsCityAndCompany({ graduationYear: 2025 }, "", now)).toBe(true);
    expect(showsCityAndCompany({ graduationYear: 2028 }, "2028", now)).toBe(
      false,
    );
    expect(showsCityAndCompany({ graduationYear: null }, "2024", now)).toBe(
      true,
    );
    // A year half typed is no year.
    expect(showsCityAndCompany({ graduationYear: null }, "202", now)).toBe(
      false,
    );
  });
  it("keeps showing while a saved city or company holds a value", () => {
    expect(
      showsCityAndCompany({ graduationYear: 2029, currentCompany: "Acme" }),
    ).toBe(true);
  });
});

describe("BIRTHDAY_MONTH_OPTIONS", () => {
  it("leads with No birthday, a blank value, then the twelve months", () => {
    expect(BIRTHDAY_MONTH_OPTIONS[0]).toEqual({
      value: "",
      label: "No birthday",
    });
    expect(BIRTHDAY_MONTH_OPTIONS).toHaveLength(13);
    expect(BIRTHDAY_MONTH_OPTIONS[3]).toEqual({ value: "3", label: "March" });
  });
});

describe("ownProfileOf", () => {
  it("narrows /v1/users/me, and is null without an id", () => {
    expect(ownProfileOf(null)).toBeNull();
    expect(ownProfileOf({ display_name: "x" })).toBeNull();
    expect(
      ownProfileOf({ id: "u1", avatar_url: "p", graduation_year: 2028 }),
    ).toMatchObject({
      id: "u1",
      photoUrl: "p",
      graduationYear: 2028,
      birthdayVisibility: "nobody",
      nameLocked: false,
    });
  });
});

describe("ownStatusLine", () => {
  it("is your line, the away word first, else the status in a word", () => {
    expect(ownStatusLine({ status: "online", line: null }, null)).toBe(
      "Online",
    );
    expect(ownStatusLine({ status: "online", line: "At practice" }, null)).toBe(
      "At practice",
    );
    expect(
      ownStatusLine({ status: "dnd", line: "At practice" }, "Do Not Disturb"),
    ).toBe("Do Not Disturb · At practice");
    expect(ownStatusLine(null, null)).toBe("");
  });
});
