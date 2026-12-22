import { describe, expect, it } from "vitest";
import {
  DISCORD_IMPORT_COPY,
  discordImportedMessagesLabel,
  discordImportingLabel,
} from "./officer-tools-copy";

describe("Discord import row values (#6031)", () => {
  it("counts messages in the singular and plural", () => {
    expect(discordImportedMessagesLabel(1)).toBe("1 message");
    expect(discordImportedMessagesLabel(0)).toBe("0 messages");
    expect(discordImportedMessagesLabel(4120)).toBe("4,120 messages");
  });

  it("says Importing with a percent only once there is one", () => {
    expect(discordImportingLabel(null)).toBe("Importing");
    expect(discordImportingLabel(42)).toBe("Importing 42%");
  });

  it("keeps the page's own words for the states a row can be in", () => {
    expect(DISCORD_IMPORT_COPY.rowState).toEqual({
      notStarted: "Not started",
      waiting: "Waiting to start",
      deleting: "Deleting",
      stoppedOnError: "Stopped on an error",
      deletionStopped: "Deletion stopped",
      stopped: "Stopped",
    });
  });
});
