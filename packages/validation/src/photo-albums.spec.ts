import { describe, expect, it } from "vitest";
import {
  addPickedPhotosLabel,
  deleteAlbumConfirm,
  PHOTOS_COPY,
  PHOTOS_WRITE_FAILED,
  photoCountLabel,
  photosFailure,
  removeAlbumPhotoConfirm,
  searchAlbumsLabel,
} from "./photo-albums";

describe("Photos' words (#6263)", () => {
  it("counts photos in words, singular for one", () => {
    expect(photoCountLabel(0)).toBe("0 photos");
    expect(photoCountLabel(1)).toBe("1 photo");
    expect(photoCountLabel(12)).toBe("12 photos");
  });

  it("says how many albums Photos' search looks through", () => {
    expect(searchAlbumsLabel(1)).toBe("Search 1 album");
    expect(searchAlbumsLabel(6)).toBe("Search 6 albums");
  });

  it("names how many photos an add will take", () => {
    expect(addPickedPhotosLabel(0)).toBe("Add photos");
    expect(addPickedPhotosLabel(3)).toBe("Add 3 photos");
  });

  it("says what a delete takes and what stays", () => {
    expect(deleteAlbumConfirm("Formal")).toEqual({
      title: "Delete Formal?",
      body: "Photos uploaded to it are deleted too. Photos from chat stay in chat.",
      action: "Delete album",
    });
    expect(removeAlbumPhotoConfirm(true).body).toBe("It stays in chat.");
    expect(removeAlbumPhotoConfirm(false).body).toMatch(/deleted/);
  });

  it("says what failed, then why", () => {
    expect(
      photosFailure(PHOTOS_WRITE_FAILED.create, "Try again in a moment."),
    ).toBe("Couldn't create the album. Try again in a moment.");
  });

  it("builds the add's limits from the shared numbers", () => {
    expect(PHOTOS_COPY.tooMany).toBe("Up to 50 photos at a time.");
    expect(PHOTOS_COPY.skipped).toBe(
      "Some photos weren't added. Photos can be JPEG, PNG, GIF or WebP, up to 25 MB.",
    );
  });
});
