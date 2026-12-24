import { describe, expect, it } from "vitest";
import {
  CHAT_REPORTS_SETTINGS_PATH,
  chatSettingsPagePath,
} from "./settings-paths";

describe("the addresses", () => {
  it("builds the Chat pages'", () => {
    expect(chatSettingsPagePath("background")).toBe(
      "/settings?tab=chat&page=background",
    );
    expect(CHAT_REPORTS_SETTINGS_PATH).toBe("/settings?tab=chat&page=reports");
  });
});
