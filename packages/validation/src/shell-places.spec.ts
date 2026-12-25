import { describe, expect, it } from "vitest";
import { ASK_COPY } from "./ask";
import {
  askAboutLabel,
  BAR_WORDS,
  channelsHomeReads,
  chapterPageLabel,
  hasShellPlace,
  mayOpenChapterSettings,
  SHELL_PLACE_NAMES,
  SHELL_PLACES,
  shellPlaces,
} from "./shell-places";

const allOn = {};
const member = ["members:view"];

describe("shellPlaces", () => {
  it("gives a plain member Messages, Calendar, Resources, the Directory and Photos", () => {
    expect(shellPlaces({ permissions: member, enabledModules: allOn })).toEqual(
      ["messages", "calendar", "resources", "directory", "photos"],
    );
  });

  it("gives an exec every place, in the shell's order", () => {
    expect(shellPlaces({ permissions: ["*"], enabledModules: allOn })).toEqual([
      ...SHELL_PLACES,
    ]);
  });

  it("hides a place whose module the chapter has off", () => {
    const places = shellPlaces({
      permissions: ["*"],
      enabledModules: {
        events: false,
        documents: false,
        meetings: false,
        backwork: false,
        rush: false,
      },
    });
    // Photos has no module: the chapter's albums stay.
    expect(places).toEqual([
      "messages",
      "directory",
      "photos",
      "chapterSettings",
    ]);
  });

  it("keeps Resources while any of its three shelves is open", () => {
    const off = { documents: false, meetings: false, backwork: false };
    expect(
      hasShellPlace("resources", {
        permissions: member,
        enabledModules: { ...off, meetings: true },
      }),
    ).toBe(true);
    // Backwork alone is a shelf only for those who may add to it.
    const backworkOnly = { ...off, backwork: true };
    expect(
      hasShellPlace("resources", {
        permissions: member,
        enabledModules: backworkOnly,
      }),
    ).toBe(false);
    expect(
      hasShellPlace("resources", {
        permissions: ["backwork:upload"],
        enabledModules: backworkOnly,
      }),
    ).toBe(true);
  });

  it("shows Recruitment only to a member who holds both of its grants", () => {
    const access = (permissions: string[]) => ({
      permissions,
      enabledModules: allOn,
    });
    expect(hasShellPlace("recruitment", access(["rush:view"]))).toBe(false);
    expect(hasShellPlace("recruitment", access(member))).toBe(false);
    expect(
      hasShellPlace("recruitment", access(["members:view", "rush:view"])),
    ).toBe(true);
  });

  it("gives a member with no grants only what needs none", () => {
    expect(shellPlaces({ permissions: [], enabledModules: allOn })).toEqual([
      "messages",
      "calendar",
      "resources",
    ]);
  });

  it("gives a council's space Messages and the Directory, and its settings to who may open them", () => {
    expect(
      shellPlaces({
        permissions: ["*"],
        enabledModules: allOn,
        kind: "council",
      }),
    ).toEqual(["messages", "directory", "chapterSettings"]);
  });

  it("names every place", () => {
    for (const place of SHELL_PLACES) {
      expect(SHELL_PLACE_NAMES[place].trim()).not.toBe("");
    }
  });
});

describe("mayOpenChapterSettings", () => {
  it("opens for the chapter's configuration, its roles, or making a channel", () => {
    expect(mayOpenChapterSettings(["chapter-config:view"])).toBe(true);
    expect(mayOpenChapterSettings(["roles:manage"])).toBe(true);
    expect(mayOpenChapterSettings(["*"])).toBe(true);
  });

  it("stays shut for a plain member, and while nothing is known", () => {
    expect(mayOpenChapterSettings(member)).toBe(false);
    expect(mayOpenChapterSettings([])).toBe(false);
    expect(mayOpenChapterSettings(undefined)).toBe(false);
    expect(mayOpenChapterSettings(null)).toBe(false);
  });
});

describe("channelsHomeReads (#8304, #8301)", () => {
  it("follows each part's own module, and gives a council neither", () => {
    expect(
      channelsHomeReads({ permissions: [], enabledModules: null }),
    ).toEqual({ events: true, tasks: true });
    expect(
      channelsHomeReads({ permissions: [], enabledModules: { events: false } }),
    ).toEqual({ events: false, tasks: true });
    expect(
      channelsHomeReads({ permissions: [], enabledModules: { tasks: false } }),
    ).toEqual({ events: true, tasks: false });
    expect(
      channelsHomeReads({
        permissions: [],
        enabledModules: null,
        kind: "council",
      }),
    ).toEqual({ events: false, tasks: false });
  });
});

describe("the shell's lines that carry a name (#6447)", () => {
  it("asks about the words typed, without the space around them", () => {
    expect(askAboutLabel(" banquet ")).toBe(
      'Ask Frapp Intelligence about "banquet"',
    );
  });

  it("names the chapter's page for a screen reader, with or without a name", () => {
    expect(chapterPageLabel("Northfield")).toBe(
      "Northfield, the chapter's page",
    );
    expect(chapterPageLabel("  ")).toBe("The chapter's page");
    expect(chapterPageLabel(undefined)).toBe("The chapter's page");
  });

  it("offers to ask by Frapp Intelligence's own name", () => {
    expect(BAR_WORDS.ask).toBe(`Ask ${ASK_COPY.name}`);
    expect(BAR_WORDS.ask.startsWith(BAR_WORDS.askShort)).toBe(true);
  });
});
