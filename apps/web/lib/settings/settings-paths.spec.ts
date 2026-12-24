import { describe, expect, it } from "vitest";
import {
  CHAT_REPORTS_SETTINGS_PATH,
  channelSettingsPath,
  chatSettingsPagePath,
} from "./settings-paths";

describe("the addresses", () => {
  it("builds a channel's, its pages', its description's and the Chat page's", () => {
    expect(channelSettingsPath("c 1")).toBe(
      "/settings?tab=chat&page=chat-admin&channel=c%201",
    );
    expect(channelSettingsPath("c1", "see")).toBe(
      "/settings?tab=chat&page=see&channel=c1",
    );
    expect(chatSettingsPagePath("background")).toBe(
      "/settings?tab=chat&page=background",
    );
    expect(CHAT_REPORTS_SETTINGS_PATH).toBe("/settings?tab=chat&page=reports");
  });
});
