import { describe, expect, it } from "vitest";
import {
  albumMadeForBurst,
  forgetAlbumForBurst,
  rememberAlbumForBurst,
} from "./use-photo-burst-offer";

/**
 * The album made for a burst whose photos didn't join it (#6892): kept
 * outside the Make an album dialog on web and the phone, so a retry adds to
 * that album and never makes a second.
 */
describe("the album made for a burst", () => {
  it("is remembered by the burst's key until its photos join it", () => {
    expect(albumMadeForBurst("m1")).toBeNull();
    rememberAlbumForBurst("m1", { id: "album-1", title: "Rush" });
    expect(albumMadeForBurst("m1")).toEqual({ id: "album-1", title: "Rush" });
    // Another burst has none of its own.
    expect(albumMadeForBurst("m9")).toBeNull();
    forgetAlbumForBurst("m1");
    expect(albumMadeForBurst("m1")).toBeNull();
  });
});
