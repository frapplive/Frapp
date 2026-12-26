import { describe, expect, it } from "vitest";
import {
  ALBUM_AUDIENCE_LINES,
  addPickedPhotosLabel,
  albumLockWord,
  albumPeopleLabel,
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
    expect(photoCountLabel(2432)).toBe("2,432 photos");
  });

  it("counts who added an album's photos, singular for one", () => {
    expect(albumPeopleLabel(1)).toBe("Photos from 1 person");
    expect(albumPeopleLabel(36)).toBe("Photos from 36 people");
    expect(albumPeopleLabel(1204)).toBe("Photos from 1,204 people");
  });

  it("names the channel whose people see an album, or some photos in one", () => {
    expect(albumLockWord("exec-board")).toBe("Only people in exec-board");
    expect(ALBUM_AUDIENCE_LINES.album("exec-board")).toBe(
      "Only people in exec-board will see this album.",
    );
    expect(ALBUM_AUDIENCE_LINES.these("exec-board")).toBe(
      "Only people in exec-board will see these.",
    );
    expect(ALBUM_AUDIENCE_LINES.its("exec-board")).toBe(
      "Only people in exec-board will see its photos.",
    );
  });

  it("says how many albums Photos' search looks through", () => {
    expect(searchAlbumsLabel(1)).toBe("Search 1 album");
    expect(searchAlbumsLabel(6)).toBe("Search 6 albums");
  });

  it("names how many photos an add will take", () => {
    expect(addPickedPhotosLabel(0)).toBe("Add photos");
    expect(addPickedPhotosLabel(3)).toBe("Add 3 photos");
  });

  it("says what a delete takes", () => {
    expect(deleteAlbumConfirm("Formal")).toEqual({
      title: "Delete Formal?",
      body: "Photos uploaded to it are deleted too.",
      action: "Delete album",
    });
    expect(removeAlbumPhotoConfirm(true).body).toBe("It stays in chat.");
    expect(removeAlbumPhotoConfirm(false).body).toMatch(/deletes/);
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
