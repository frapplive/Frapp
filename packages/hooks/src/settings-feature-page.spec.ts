import { describe, expect, it } from "vitest";
import {
  FEATURE_PAGE_WORDS,
  featurePage,
  featureSwitchLine,
  featureTabFrom,
  featureTabOpen,
  featureTabs,
} from "./settings-feature-page";
import { settingsPageView } from "./settings-pages";

/** The feature pages' shared model (3F7, #7449; R12Chapter, R12Phones). */
describe("a feature page", () => {
  it("holds a tab per module, each with the module it switches", () => {
    const tabs = featureTabs(featurePage("chapter-chat"));
    expect(tabs.map((tab) => [tab.id, tab.module?.key])).toEqual([
      ["chat", "chat"],
      ["announcements", "announcements"],
      ["polls", "polls"],
    ]);
  });

  it("is one untitled tab on a page with none", () => {
    const tabs = featureTabs(featurePage("meetings"));
    expect(tabs).toHaveLength(1);
    expect(tabs[0]!.id).toBeUndefined();
    expect(tabs[0]!.module?.key).toBe("meetings");
  });

  it("leaves a beta-off module's tab without a switch", () => {
    // Dues lives on Plan and billing and is off for every chapter in the beta.
    expect(featureTabs(featurePage("billing"))[0]!.module).toBeUndefined();
  });

  it("opens the tab an address names, else the first", () => {
    const page = featurePage("chapter-chat");
    expect(featureTabFrom(page, "polls").id).toBe("polls");
    expect(featureTabFrom(page, "nonsense").id).toBe("chat");
    expect(featureTabFrom(page, null).id).toBe("chat");
  });

  it.each(["study", "service"])(
    "opens Hours from a kept link to its old %s tab",
    (gone) => {
      const page = featurePage("points-and-hours");
      expect(featureTabFrom(page, gone).id).toBe("hours");
    },
  );

  it("says what an off switch brings back, and nothing about the role", () => {
    const polls = featureTabFrom(featurePage("chapter-chat"), "polls").module!;
    expect(featureSwitchLine(polls, true)).toBeUndefined();
    expect(featureSwitchLine(polls, false)).toBe(
      FEATURE_PAGE_WORDS.offLine(polls.offNote),
    );
    const chat = featureTabFrom(featurePage("chapter-chat"), "chat").module!;
    expect(featureSwitchLine(chat, false)).toBeUndefined();
  });

  it("draws past the switch only while the module is on", () => {
    const page = featurePage("chapter-chat");
    expect(featureTabOpen(featureTabFrom(page, "polls"), false)).toBe(false);
    expect(featureTabOpen(featureTabFrom(page, "polls"), true)).toBe(true);
    // Always on: never hidden.
    expect(featureTabOpen(featureTabFrom(page, "chat"), false)).toBe(true);
  });

  it("reads the lists a page opens from its address", () => {
    expect(settingsPageView("reports")).toBe("reports");
    expect(settingsPageView("channels")).toBe("channels");
    expect(settingsPageView("not-a-view")).toBeUndefined();
  });
});
