import { describe, expect, it } from "vitest";
import { channelAlbumLine } from "./channel-settings-copy";

describe("channelAlbumLine (#6438)", () => {
  it("says nothing while the switch is off: the label already does", () => {
    expect(
      channelAlbumLine({ following: false, open: true, albumTitle: "flicks" }),
    ).toBeNull();
  });

  it("names the album the photos go to while on", () => {
    expect(
      channelAlbumLine({ following: true, open: true, albumTitle: "flicks" }),
    ).toBe("Photos posted here go to “flicks”.");
  });

  it("says the album is as private as a channel not everyone can see (#6439 A)", () => {
    expect(
      channelAlbumLine({ following: true, open: false, albumTitle: "flicks" }),
    ).toBe(
      "Photos posted here go to “flicks”. Only people in this channel see it.",
    );
  });
});
