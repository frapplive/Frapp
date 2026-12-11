import { describe, expect, it } from "vitest";
import { isTabPath, memberPath, personPath, profilePath, TABS } from "./places";

/**
 * Where a person opens (#7546), and your Profile on a tab (3D7, #7439):
 * your own row is your Profile tab, gone down to; anyone else's is their
 * member page, pushed.
 */
describe("personPath", () => {
  it("opens your own row on your Profile tab", () => {
    expect(personPath("u1", "u1")).toBe(TABS.profile.path);
    expect(isTabPath(personPath("u1", "u1"))).toBe(true);
  });

  it("opens anyone else's member page, and anyone's while the viewer is unknown", () => {
    expect(personPath("u2", "u1")).toBe(memberPath("u2"));
    expect(personPath("u1", null)).toBe(memberPath("u1"));
    expect(isTabPath(personPath("u2", "u1"))).toBe(false);
  });
});

describe("profilePath", () => {
  it("names the tab, and New's Log hours, on the Profile tab", () => {
    expect(profilePath("points")).toBe("/x/profile?open=points");
    expect(profilePath("service", { logHours: true })).toBe(
      "/x/profile?open=service&new=1",
    );
    expect(isTabPath(profilePath("study"))).toBe(true);
  });
});
