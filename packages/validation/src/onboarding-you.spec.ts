import { describe, expect, it } from "vitest";
import {
  needsName,
  onboardingProfileAnsweredProperties,
} from "./onboarding-you";

describe("needsName", () => {
  it("asks when there is no name, or only the API's stand-in", () => {
    expect(needsName(null)).toBe(true);
    expect(needsName("  ")).toBe(true);
    expect(needsName("Member")).toBe(true);
  });

  it("asks when the name is only the email before the @", () => {
    expect(needsName("jreyes2027", "jreyes2027@example.com")).toBe(true);
    expect(needsName("JReyes2027", "jreyes2027@example.com")).toBe(true);
  });

  it("takes a real name, even one that shares a word with the email", () => {
    expect(needsName("Jordan Reyes", "jordan@example.edu")).toBe(false);
    expect(needsName("jordan", undefined)).toBe(false);
  });
});

describe("onboardingProfileAnsweredProperties", () => {
  it("says what came out of the screen, never the name", () => {
    expect(
      onboardingProfileAnsweredProperties({
        hadPhoto: false,
        hasPhoto: true,
        hadName: false,
        nameChanged: true,
      }),
    ).toEqual({ photo: "added", name_step: "added" });
    expect(
      onboardingProfileAnsweredProperties({
        hadPhoto: true,
        hasPhoto: true,
        hadName: true,
        nameChanged: false,
      }),
    ).toEqual({ photo: "had", name_step: "kept" });
  });
});
