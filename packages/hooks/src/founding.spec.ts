import { describe, expect, it } from "vitest";
import { EMPTY_CHAPTER_IDENTITY } from "./chapter-identity";
import {
  choiceByHand,
  choiceFromDirectoryRow,
  directoryRowName,
  directoryRowTitle,
  foundingChannelNames,
  foundingMarkChapter,
  isAlreadyOnFrapp,
  foundChapterBody,
  founderClassName,
  foundingArrival,
  foundingChannelChips,
  foundingChapterName,
  foundingChoiceIsComplete,
  foundingShareText,
  heldFoundingChoice,
  holdFoundingChoice,
  identityFromDirectoryRow,
  organizationFromSearch,
} from "./founding";
import type { ChapterDirectoryResult } from "./use-chapter-directory";

const ROW: ChapterDirectoryResult = {
  id: "dir-1",
  org_letters: "ΦΓΔ",
  org_name: "Phi Gamma Delta",
  archetype: "ifc",
  chapter_designation: "Tau Nu",
  university: "State University",
  university_short: "SU",
  founded_year: 1990,
  default_colors: { accent: "#C9A227" },
  website: null,
  on_frapp: false,
};

describe("identityFromDirectoryRow", () => {
  it("fills the row's names, letters and year", () => {
    const identity = identityFromDirectoryRow(ROW, {
      identity: EMPTY_CHAPTER_IDENTITY,
      matchedOrgName: null,
    });
    expect(identity).toMatchObject({
      name: "Phi Gamma Delta",
      university: "State University",
      greekLetters: "ΦΓΔ",
      designation: "Tau Nu",
      schoolShort: "SU",
      foundedYear: "1990",
    });
    expect(identity.colorAccent).toMatch(/^#[0-9A-F]{6}$/);
  });

  it("turns the letters off for an organization that doesn't show them", () => {
    const identity = identityFromDirectoryRow(ROW, {
      identity: EMPTY_CHAPTER_IDENTITY,
      matchedOrgName: null,
    });
    expect(identity.showGreekLetters).toBe(false);
  });
});

describe("organizationFromSearch", () => {
  it("gives a search typed in lower case its capitals", () => {
    expect(organizationFromSearch("kappa tau gamma")).toBe("Kappa Tau Gamma");
    expect(organizationFromSearch("  omega   chi delta ")).toBe(
      "Omega Chi Delta",
    );
    expect(organizationFromSearch("tri-pi")).toBe("Tri-Pi");
  });

  it("keeps anything typed with a capital as it was typed", () => {
    expect(organizationFromSearch("Kappa tau gamma")).toBe("Kappa tau gamma");
    expect(organizationFromSearch("ZBZ")).toBe("ZBZ");
    expect(organizationFromSearch("FarmHouse of iowa")).toBe(
      "FarmHouse of iowa",
    );
  });
});

describe("the choice held between Find your chapter and the founder's path", () => {
  it("is what was last held, until it is let go", () => {
    expect(heldFoundingChoice()).toBeNull();
    const choice = choiceFromDirectoryRow(ROW, null);
    holdFoundingChoice(choice);
    expect(heldFoundingChoice()).toBe(choice);
    holdFoundingChoice(null);
    expect(heldFoundingChoice()).toBeNull();
  });
});

describe("the founder's choice", () => {
  it("from a row keeps the row and its organization type", () => {
    const choice = choiceFromDirectoryRow(ROW, null);
    expect(choice.directoryId).toBe("dir-1");
    expect(choice.matchedOrgName).toBe("Phi Gamma Delta");
    expect(choice.archetype).toBe("ifc");
    expect(foundingChapterName(choice.identity)).toBe("Tau Nu");
  });

  it("by hand has no row, and an unknown type falls back to IFC", () => {
    const choice = choiceByHand({
      org: "Northfield",
      chapter: "",
      school: "Ridge State",
      archetype: "nonsense",
    });
    expect(choice.directoryId).toBeNull();
    expect(choice.archetype).toBe("ifc");
    expect(choice.identity.name).toBe("Northfield");
    expect(choice.identity.university).toBe("Ridge State");
    expect(foundingChapterName(choice.identity)).toBe("Northfield");
    expect(foundingChoiceIsComplete(choice)).toBe(true);
    expect(
      foundingChoiceIsComplete({
        ...choice,
        identity: { ...choice.identity, university: "" },
      }),
    ).toBe(false);
  });

  it("sends today's onboarding body, with the row and the Terms", () => {
    const body = foundChapterBody(choiceFromDirectoryRow(ROW, null));
    expect(body).toMatchObject({
      name: "Phi Gamma Delta",
      university: "State University",
      org_archetype: "ifc",
      directory_id: "dir-1",
      accept_terms_privacy: true,
      branding: { show_greek_letters: false, designation: "Tau Nu" },
    });
  });

  it("sends no directory id for a chapter described by hand", () => {
    const body = foundChapterBody(
      choiceByHand({
        org: "Northfield",
        chapter: "",
        school: "RS",
        archetype: "ifc",
      }),
    );
    expect("directory_id" in body).toBe(false);
    expect("school_id" in body).toBe(false);
  });

  it("sends the school picked for one described by hand", () => {
    const body = foundChapterBody(
      choiceByHand({
        org: "Northfield",
        chapter: "",
        school: "Ridge State",
        archetype: "ifc",
        schoolId: "school-1",
      }),
    );
    expect(body).toMatchObject({
      university: "Ridge State",
      school_id: "school-1",
    });
  });
});

describe("foundingChannelChips", () => {
  it("shows three, then a count", () => {
    expect(foundingChannelChips(["a", "b", "c", "d", "e", "f"])).toEqual({
      chips: ["a", "b", "c"],
      more: 3,
    });
    expect(foundingChannelChips(["a"])).toEqual({ chips: ["a"], more: 0 });
  });
});

const HOUSE = {
  classes: [
    { id: "k-24", name: "Fall 2024" },
    { id: "k-25", name: "Spring 2025" },
  ],
  viewer_member_id: "m-founder",
  members: [
    {
      id: "m-founder",
      display_name: "Marcus Hill",
      pledge_class_id: "k-25",
      joined_at: "2026-12-13T20:00:00.000Z",
    },
    {
      id: "m-dev",
      display_name: "Dev Patel",
      pledge_class_id: null,
      joined_at: "2026-12-13T20:05:00.000Z",
    },
    {
      id: "m-chris",
      display_name: "Chris Okafor",
      pledge_class_id: "k-24",
      joined_at: "2026-12-13T20:09:00.000Z",
    },
  ],
};

describe("foundingArrival", () => {
  it("counts everyone home and names the newest brother, never the founder", () => {
    expect(foundingArrival(HOUSE, "2026-12-13T20:01:00.000Z")).toEqual({
      home: 3,
      newest: {
        memberId: "m-chris",
        name: "Chris Okafor",
        className: "Fall 2024",
      },
      arrivedIds: ["m-dev", "m-chris"],
    });
  });

  it("only rings who arrived since the screen opened", () => {
    expect(
      foundingArrival(HOUSE, "2026-12-13T20:06:00.000Z").arrivedIds,
    ).toEqual(["m-chris"]);
  });

  it("has nobody to name before anyone joins", () => {
    const alone = { ...HOUSE, members: HOUSE.members.slice(0, 1) };
    expect(foundingArrival(alone, null)).toEqual({
      home: 1,
      newest: null,
      arrivedIds: [],
    });
  });
});

describe("founderClassName", () => {
  it("names the founder's class, or none for the ground floor", () => {
    expect(founderClassName(HOUSE)).toBe("Spring 2025");
    expect(
      founderClassName({
        ...HOUSE,
        members: [{ ...HOUSE.members[0]!, pledge_class_id: null }],
      }),
    ).toBeNull();
  });
});

describe("foundingShareText", () => {
  it("puts the message before the link", () => {
    expect(
      foundingShareText(" Grab your seat ", "https://x/join?token=t"),
    ).toBe("Grab your seat https://x/join?token=t");
    expect(foundingShareText("", "https://x")).toBe("https://x");
  });
});

describe("the pieces both apps share (#6562 review)", () => {
  it("names a row the same on both apps", () => {
    expect(directoryRowName(ROW)).toBe("Phi Gamma Delta · Tau Nu");
    expect(
      directoryRowName({
        ...ROW,
        org_name: "",
        org_letters: "ΣΧ",
        chapter_designation: null,
      }),
    ).toBe("ΣΧ");
  });

  it("draws a row's name so it only breaks before the chapter, which stays whole", () => {
    const title = directoryRowTitle({
      ...ROW,
      org_name: "Kappa Kappa Gamma",
      chapter_designation: "Eta Tau",
    });
    expect(title).toBe("Kappa Kappa Gamma\u00A0· Eta\u00A0Tau");
    // The same words as the name, whatever the spaces.
    expect(title.replace(/\u00A0/g, " ")).toBe("Kappa Kappa Gamma · Eta Tau");
    expect(directoryRowTitle({ ...ROW, chapter_designation: null })).toBe(
      "Phi Gamma Delta",
    );
  });

  it("tells the 409 that sends the founder back to Find", () => {
    expect(isAlreadyOnFrapp({ code: "chapter.already_on_frapp" })).toBe(true);
    expect(isAlreadyOnFrapp({ code: "chapter.start_daily_limit" })).toBe(false);
    expect(isAlreadyOnFrapp(new Error("x"))).toBe(false);
  });

  it("draws the mark under the name the chapter will have", () => {
    const choice = choiceByHand({
      org: "Northfield",
      chapter: "Alpha",
      school: "Ridge State",
      archetype: "ifc",
    });
    expect(foundingMarkChapter(choice).name).toBe("Northfield");
  });

  it("names the channels without direct messages or hidden ones", () => {
    expect(
      foundingChannelNames([
        { name: "general", type: "PUBLIC" },
        { name: "dm", type: "DM" },
        { name: "secret", type: "PUBLIC", hidden: true },
        { name: "announcements", type: "PUBLIC" },
      ]),
    ).toEqual(["general", "announcements"]);
    expect(foundingChannelNames(undefined)).toEqual([]);
  });
});
