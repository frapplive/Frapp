import { describe, expect, it } from "vitest";
import { channelAlbumRowState } from "./use-photo-albums";

const read = (over: Partial<{ open: boolean; following: boolean }> = {}) => ({
  channel_id: "c1",
  open: true,
  following: false,
  album: null,
  ...over,
});

describe("channelAlbumRowState (#6438)", () => {
  it("shows nothing until the switch is read", () => {
    expect(channelAlbumRowState(undefined, null).shown).toBe(false);
  });

  it("offers the switch on a channel the whole chapter can see", () => {
    expect(channelAlbumRowState(read(), null)).toMatchObject({
      shown: true,
      following: false,
    });
  });

  it("offers nothing on a closed channel that keeps no album", () => {
    expect(channelAlbumRowState(read({ open: false }), null).shown).toBe(false);
  });

  it("keeps the row on a closed channel that still keeps one, so it can be turned off", () => {
    expect(
      channelAlbumRowState(read({ open: false, following: true }), null),
    ).toMatchObject({ shown: true, following: true, open: false });
  });

  it("shows where the switch is going while a change is in flight", () => {
    expect(channelAlbumRowState(read(), { following: true }).following).toBe(
      true,
    );
    expect(
      channelAlbumRowState(read({ following: true }), { following: false })
        .following,
    ).toBe(false);
  });
});
