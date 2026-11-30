import { describe, expect, it } from "vitest";
import {
  addPickedPhotosLabel,
  deleteAlbumConfirm,
  photoCountLabel,
  removeAlbumPhotoConfirm,
} from "./photo-albums";

describe("Photos' words (#6263)", () => {
  it("counts photos in words, singular for one", () => {
    expect(photoCountLabel(0)).toBe("0 photos");
    expect(photoCountLabel(1)).toBe("1 photo");
    expect(photoCountLabel(12)).toBe("12 photos");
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
});
