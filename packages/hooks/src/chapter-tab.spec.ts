import { describe, expect, it } from "vitest";
import {
  BIRTHDAY_POSTS_COPY,
  CHAPTER_VOCABULARY_FIELDS,
  CHAPTER_VOCABULARY_KEYS,
  CHAPTER_VOCABULARY_TERMS,
  birthdayPostChoices,
  chapterArchetypeSwitchPatch,
  chapterIdentityFieldDiff,
  chapterIdentityValue,
  chapterMarkLettersDiff,
  chapterMarkShortNameDiff,
  chapterMarkDraftOf,
  chapterMarkValue,
  chapterProfileFieldBody,
  chapterVocabularyDraftOf,
  chapterVocabularyFieldPatch,
  chapterVocabularyValue,
  foundedYearProblem,
  offersBirthdayPosts,
  readChapterBranding,
} from "./chapter-tab";

describe("chapterProfileFieldBody", () => {
  it("sends the one field typed, trimmed", () => {
    expect(chapterProfileFieldBody("university", " Rensselaer ")).toEqual({
      university: "Rensselaer",
    });
  });

  it("sends a cleared university, so the API says what it needs", () => {
    expect(chapterProfileFieldBody("university", "  ")).toEqual({
      university: "",
    });
  });
});

describe("readChapterBranding", () => {
  it("keeps each key of the right type and drops the rest", () => {
    expect(
      readChapterBranding({
        greek_letters: "ΣΦΕ",
        short_name: 7,
        show_greek_letters: "no",
        founded_at: 1901,
      }),
    ).toEqual({
      greek_letters: "ΣΦΕ",
      short_name: undefined,
      show_greek_letters: undefined,
      designation: undefined,
      school_short: undefined,
      founded_at: 1901,
    });
  });

  it("reads nothing from a missing object", () => {
    expect(readChapterBranding(null).greek_letters).toBeUndefined();
  });
});

describe("Chapter mark", () => {
  it("saves the short name alone, keeping or clearing one (#6033)", () => {
    expect(chapterMarkShortNameDiff(" SigEp ", false)).toEqual({
      short_name: "SigEp",
    });
    expect(chapterMarkShortNameDiff("", false)).toEqual({ short_name: "" });
  });

  it("saves the switch alone", () => {
    expect(chapterMarkLettersDiff(false, false)).toEqual({
      show_greek_letters: false,
    });
    expect(chapterMarkLettersDiff(true, false)).toEqual({
      show_greek_letters: true,
    });
  });

  it("writes the letters off for an organization that hides them", () => {
    expect(chapterMarkShortNameDiff("FIJI", true)).toEqual({
      show_greek_letters: false,
      short_name: "FIJI",
    });
    expect(chapterMarkLettersDiff(true, true)).toEqual({
      show_greek_letters: false,
    });
  });

  it("reads the stored mark as the page's two fields", () => {
    expect(chapterMarkDraftOf({ short_name: "Sig Ep" })).toEqual({
      shortName: "Sig Ep",
      showLetters: true,
    });
  });

  it("names what the mark draws", () => {
    expect(
      chapterMarkValue({
        logoUrl: "https://x/logo.png",
        branding: {},
        name: "A",
      }),
    ).toBe("Logo");
    expect(
      chapterMarkValue({
        logoUrl: null,
        branding: { short_name: "Sig Ep", greek_letters: "ΣΦΕ" },
        name: "Sigma Phi Epsilon",
      }),
    ).toBe("Sig Ep");
    expect(
      chapterMarkValue({
        logoUrl: null,
        branding: { greek_letters: "ΣΦΕ" },
        name: "Sigma Phi Epsilon",
      }),
    ).toBe("ΣΦΕ");
    expect(
      chapterMarkValue({
        logoUrl: null,
        branding: { greek_letters: "ΣΦΕ", show_greek_letters: false },
        name: "Sigma Phi Epsilon",
      }),
    ).toBe("Initials");
  });

  // FIJI never shows its letters, even with the switch never turned off.
  it("never names FIJI's letters", () => {
    expect(
      chapterMarkValue({
        logoUrl: null,
        branding: { greek_letters: "ΦΓΔ" },
        name: "Phi Gamma Delta Tau Nu",
      }),
    ).toBe("Initials");
  });
});

describe("Identity & founding", () => {
  const NOW_YEAR = new Date().getFullYear();

  it("saves one field alone, a cleared one as empty (#6033)", () => {
    expect(chapterIdentityFieldDiff("schoolShort", " UCLA ")).toEqual({
      school_short: "UCLA",
    });
    expect(chapterIdentityFieldDiff("designation", "")).toEqual({
      designation: "",
    });
    expect(chapterIdentityFieldDiff("greekLetters", "ΣΦΕ")).toEqual({
      greek_letters: "ΣΦΕ",
    });
    expect(chapterIdentityFieldDiff("foundedYear", "1903")).toEqual({
      founded_at: 1903,
    });
  });

  it("says what's wrong with a founded year, or nothing", () => {
    expect(foundedYearProblem("1901", "")).toBeNull();
    expect(foundedYearProblem("1700", "")).not.toBeNull();
    expect(foundedYearProblem(String(NOW_YEAR + 2), "")).not.toBeNull();
    expect(foundedYearProblem("", "")).toBeNull();
    expect(foundedYearProblem("19", "")).toMatch(
      /^Enter a year between 1776 and \d{4}\.$/,
    );
    expect(foundedYearProblem(" ", "1901")).toMatch(
      /^A founded year can't be removed once saved\. Enter a year/,
    );
  });

  it("shows the first fact filled in", () => {
    expect(chapterIdentityValue({ designation: "Tau Nu" }, "X")).toBe("Tau Nu");
    expect(chapterIdentityValue({ founded_at: 1893 }, "X")).toBe(
      "Founded 1893",
    );
    expect(chapterIdentityValue({}, "X")).toBe("Not set");
    expect(
      chapterIdentityValue({ greek_letters: "ΦΓΔ" }, "Phi Gamma Delta Tau Nu"),
    ).toBe("Not set");
  });
});

describe("Organization type", () => {
  it("resets modules and vocabulary to the new type's defaults", () => {
    const patch = chapterArchetypeSwitchPatch("nphc");
    expect(patch.org_archetype).toBe("nphc");
    expect(patch.vocabulary).toBeDefined();
    expect(patch.enabled_modules).toBeDefined();
    expect(patch).not.toHaveProperty("branding");
  });
});

describe("Vocabulary", () => {
  it("saves one word alone, trimmed, a cleared one as empty (#6033)", () => {
    expect(chapterVocabularyFieldPatch("tier", " Board ")).toEqual({
      vocabulary: { tier: "Board" },
    });
    expect(chapterVocabularyFieldPatch("recruitment", " ")).toEqual({
      vocabulary: { recruitment: "" },
    });
  });

  it("reads Custom once a word differs from the type's", () => {
    expect(chapterVocabularyValue({}, "ifc")).toBe("Defaults");
    expect(chapterVocabularyValue({ pledge: "Associate" }, "ifc")).toBe(
      "Custom",
    );
  });

  // #6531: Points is the sixth term, stored as two words.
  it("adds Points as a sixth term of two words, after today's five", () => {
    expect(CHAPTER_VOCABULARY_FIELDS.map((field) => field.key)).toEqual([
      "recruitment",
      "pledge",
      "class",
      "order",
      "tier",
    ]);
    expect(CHAPTER_VOCABULARY_TERMS).toHaveLength(6);
    expect(CHAPTER_VOCABULARY_TERMS.at(-1)!.title).toBe("Points term");
    expect(CHAPTER_VOCABULARY_KEYS.slice(-2)).toEqual(["point", "points"]);
  });

  it("drafts and saves each points word on its own", () => {
    expect(
      chapterVocabularyDraftOf({ points: "merits", tier: "Board" }),
    ).toMatchObject({ point: "", points: "merits", tier: "Board" });
    expect(chapterVocabularyFieldPatch("point", " merit ")).toEqual({
      vocabulary: { point: "merit" },
    });
  });

  it("reads Custom for a points word, but not for a blank or default one", () => {
    expect(
      chapterVocabularyValue(
        { points: "merits" },
        "ifc",
        CHAPTER_VOCABULARY_KEYS,
      ),
    ).toBe("Custom");
    // Today's page draws five words, so it doesn't read Custom for points.
    expect(chapterVocabularyValue({ points: "merits" }, "ifc")).toBe(
      "Defaults",
    );
    expect(
      chapterVocabularyValue(
        { point: "point", points: " " },
        "ifc",
        CHAPTER_VOCABULARY_KEYS,
      ),
    ).toBe("Defaults");
  });
});

describe("Birthday posts", () => {
  const LIST = [
    { id: "general", name: "general", type: "PUBLIC" },
    { id: "officers", name: "officers", type: "PRIVATE" },
    { id: "old", name: "old", type: "PUBLIC", archived_at: "2026-01-01" },
    { id: "audit", name: "audit", type: "PUBLIC", is_audit_log: true },
  ];

  it("offers only public, live channels", () => {
    expect(LIST.filter(offersBirthdayPosts).map((c) => c.id)).toEqual([
      "general",
    ]);
  });

  it("reads Off, a channel, or paused", () => {
    expect(birthdayPostChoices(LIST, null).value).toBe(BIRTHDAY_POSTS_COPY.off);
    expect(birthdayPostChoices(LIST, "general")).toMatchObject({
      value: "#general",
      paused: false,
    });
    expect(birthdayPostChoices(LIST, "old")).toMatchObject({
      value: "#old",
      paused: true,
    });
    expect(birthdayPostChoices(LIST, "gone").value).toBe(
      BIRTHDAY_POSTS_COPY.removedChannel,
    );
  });

  it("never reads paused before the list loads", () => {
    expect(birthdayPostChoices(undefined, "general")).toMatchObject({
      loaded: false,
      paused: false,
      // Not known yet: never "A removed channel" for a channel still there.
      value: null,
    });
  });
});
