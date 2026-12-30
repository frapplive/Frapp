import { describe, expect, it } from "vitest";
import {
  SETTINGS_PHONE_LINKS,
  SETTINGS_SEARCHED_EVENT,
  searchSettingsPages,
  settingsSearchedProperties,
  type SettingsMatchGroup,
  type SettingsPagesContext,
} from "./settings-pages";
import { assertContentFreeProperties } from "@repo/validation";

/**
 * What members type into Search settings, held to what it should find.
 * Each case is a search from Paul's recording of the phone on 2026-12-19
 * ("Settings search was also really bad"), or a word from the concept he
 * picked that day.
 */
const PHONE: SettingsPagesContext = {
  permissions: ["*"],
  platform: "phone",
  aiAvailable: true,
  newSettings: true,
  isModuleEnabled: () => true,
};

const search = (query: string, ctx = PHONE) =>
  searchSettingsPages(query, ctx, { links: SETTINGS_PHONE_LINKS.ios });

/** Every find, in the order drawn: each group's pages, settings, then rows. */
const drawn = (groups: readonly SettingsMatchGroup[]) =>
  groups.flatMap((group) => [
    ...group.pages.map((page) => `page:${page.id}`),
    ...group.matches.map((match) => match.entry.id),
    ...group.links.map((link) => `link:${link.id}`),
  ]);

describe("Search settings, as members type it", () => {
  it("reads only names for a letter or two", () => {
    // "b" listed twelve, Documents and Plan among them, through words
    // nobody sees (keywords and today's rail names).
    const found = drawn(search("b"));
    expect(found).toContain("blocked-members");
    expect(found).toContain("page:billing");
    expect(found).not.toContain("document-types");
    expect(found).not.toContain("plan");
    expect(drawn(search("bl"))).toEqual(["blocked-members"]);
  });

  it("finds a page by its name before what is on it", () => {
    expect(drawn(search("notifications"))[0]).toBe("page:notifications");
    expect(drawn(search("roles"))[0]).toBe("page:roles");
    // Account's "log out" is far weaker than the Logs page: left out.
    expect(drawn(search("logs"))).toEqual(["page:logs"]);
  });

  it("reads other words from the second letter, so acronyms work", () => {
    expect(drawn(search("ai"))).toContain("page:intelligence");
    expect(drawn(search("qr"))).toContain("interest-form");
    // No empty step on the way to a word ("pa" for "password").
    expect(drawn(search("pa")).length).toBeGreaterThan(0);
  });

  it("keeps Your settings above Chapter settings while typing", () => {
    for (const query of ["t", "th", "the", "them", "theme"]) {
      const areas = search(query).map((group) => group.area);
      if (areas.length === 2) expect(areas).toEqual(["personal", "chapter"]);
    }
  });

  it("draws a setting named as its page once, as the page", () => {
    const found = drawn(search("linked apps"));
    expect(found).toContain("page:linked-apps");
    expect(found).not.toContain("linked-apps");
  });

  it.each([
    ["dark", "page:appearance"],
    ["theme", "page:appearance"],
    ["invite", "page:members"],
    ["mute", "conversations-you-changed"],
    ["rush", "page:recruitment"],
    ["password", "page:account"],
    ["what's new", "link:whats-new"],
    ["review", "link:rate"],
    ["rate frapp", "link:rate"],
    ["terms", "link:legal"],
    ["privacy", "link:legal"],
  ])("finds %s", (query, expected) => {
    expect(drawn(search(query))).toContain(expected);
  });

  it("finds the switch to be found only for someone who is offered it", () => {
    for (const query of ["find me", "other chapters", "let people"]) {
      expect(drawn(search(query, { ...PHONE, findable: true }))).toContain(
        "findable",
      );
      expect(drawn(search(query))).not.toContain("findable");
    }
    expect(drawn(search("dues", { ...PHONE, findable: true }))).toEqual(
      drawn(search("dues")),
    );
  });

  it("finds the phone's own rows only where they are drawn", () => {
    expect(drawn(searchSettingsPages("what's new", PHONE))).toEqual([]);
  });

  it("never hides a setting under Rate Frapp on the way to its word", () => {
    expect(drawn(search("rat"))).toContain("service-rules");
    expect(drawn(search("ra"))).toContain("service-rules");
    expect(drawn(search("start"))).not.toContain("link:rate");
  });

  it("has Rate Frapp only on a phone whose store takes reviews (#9409)", () => {
    const ids = (phone: "ios" | "android") =>
      SETTINGS_PHONE_LINKS[phone].map(({ id }) => id);
    expect(ids("ios")).toEqual(["whats-new", "rate", "legal"]);
    expect(ids("android")).toEqual(["whats-new", "legal"]);
  });

  it("names a setting's tab only where the page's name doesn't", () => {
    const hints = search("channels")
      .flatMap((group) => group.matches)
      .map((match) => match.hint);
    expect(hints).toContain("Chapter chat");
    expect(hints).not.toContain("Chapter chat · Chat");
    const hintOf = (query: string, id: string) =>
      search(query)
        .flatMap((group) => group.matches)
        .find((match) => match.entry.id === id)?.hint;
    expect(hintOf("service hours goal", "service-goals")).toBe(
      "Points and hours",
    );
    expect(hintOf("event types", "event-types")).toBe("Calendar · Events");
  });

  it("finds who owes study hours by what an officer would call it (#8758)", () => {
    for (const query of ["study hours", "scholarship", "who owes"]) {
      expect(drawn(search(query))).toContain("study-hours");
    }
  });
});

describe("settingsSearchedProperties", () => {
  it("sends a search's shape, never its words", () => {
    const groups = search("quiet hours");
    const properties = settingsSearchedProperties({
      query: "quiet hours",
      groups,
      opened: { kind: "setting", id: "quiet-hours" },
      surface: "list",
    });
    expect(properties).toEqual({
      surface: "list",
      query_length: 11,
      query_word_count: 2,
      result_count: drawn(groups).length,
      zero_result: false,
      opened_kind: "setting",
      opened_id: "quiet-hours",
    });
    expect(() =>
      assertContentFreeProperties({
        name: SETTINGS_SEARCHED_EVENT,
        properties,
      }),
    ).not.toThrow();
    expect(Object.values(properties)).not.toContain("quiet hours");
  });

  it("marks a search that found nothing", () => {
    expect(
      settingsSearchedProperties({
        query: "zzzz",
        groups: search("zzzz"),
        opened: { kind: "none" },
        surface: "window",
      }),
    ).toMatchObject({
      result_count: 0,
      zero_result: true,
      opened_kind: "none",
      opened_id: null,
    });
  });
});
