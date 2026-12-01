import { describe, expect, it } from "vitest";
import { channelAlbumRowState } from "./use-photo-albums";

const read = (
  over: Partial<{ open: boolean; can_keep: boolean; following: boolean }> = {},
) => ({
  channel_id: "c1",
  open: true,
  can_keep: true,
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

  it("offers the switch on a private channel too (#6439 A)", () => {
    expect(channelAlbumRowState(read({ open: false }), null)).toMatchObject({
      shown: true,
      open: false,
    });
  });

  it("offers nothing on a channel that can't keep an album", () => {
    expect(
      channelAlbumRowState(read({ open: false, can_keep: false }), null).shown,
    ).toBe(false);
  });

  it("keeps the row on one that still keeps an album, so it can be turned off", () => {
    expect(
      channelAlbumRowState(
        read({ open: false, can_keep: false, following: true }),
        null,
      ),
    ).toMatchObject({ shown: true, following: true });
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
