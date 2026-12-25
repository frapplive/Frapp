import { describe, expect, it } from "vitest";
import { chatSettingsPagePath } from "./settings-paths";

describe("the addresses", () => {
  it("builds the Chat pages'", () => {
    expect(chatSettingsPagePath("background")).toBe(
      "/settings?tab=chat&page=background",
    );
    expect(chatSettingsPagePath("reports")).toBe(
      "/settings?tab=chat&page=reports",
    );
  });
});
