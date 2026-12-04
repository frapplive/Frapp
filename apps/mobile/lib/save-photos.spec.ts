import * as FileSystem from "expo-file-system/legacy";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MediaLibraryModule } from "./media-library";
import { savePhotos } from "./save-photos";
import { offerPhotosSettings, saveMessage } from "./use-save-photos";

/**
 * Save to Photos (`lib/save-photos.ts`). What these pin: the add-only prompt
 * comes first and a no stops everything; a saved file is named by a viewable
 * image type (the declared one, else the one the server sent), never by a
 * name a member typed; anything that isn't an image is never saved; and a
 * mixed result says how many made it.
 */
const fs = vi.mocked(FileSystem);

function library(
  permission = { granted: true, canAskAgain: true },
): MediaLibraryModule & {
  requestPermissionsAsync: ReturnType<typeof vi.fn>;
  saveToLibraryAsync: ReturnType<typeof vi.fn>;
} {
  return {
    requestPermissionsAsync: vi.fn().mockResolvedValue(permission),
    saveToLibraryAsync: vi.fn().mockResolvedValue(undefined),
  };
}

const CHAT = {
  id: "att-1",
  url: "https://example.test/signed/a",
  filename: "Formal 2026.JPG",
  contentType: "image/jpeg",
};
const ALBUM = { id: "photo-1", url: "https://example.test/signed/b" };

beforeEach(() => {
  vi.clearAllMocks();
  fs.downloadAsync.mockImplementation(async (_url, fileUri) => ({
    uri: fileUri,
    status: 200,
    headers: { "Content-Type": "image/png" },
    mimeType: null,
  }));
});

describe("savePhotos", () => {
  it("asks for add-only access, then saves under the declared type's extension", async () => {
    const lib = library();

    await expect(savePhotos([CHAT], lib)).resolves.toEqual({
      kind: "saved",
      saved: 1,
    });

    expect(lib.requestPermissionsAsync).toHaveBeenCalledWith(true);
    expect(lib.saveToLibraryAsync).toHaveBeenCalledWith(
      "file:///cache/photo-save/att-1/Formal_2026.jpg",
    );
  });

  it("names a photo with no declared type by the type the server sent", async () => {
    const lib = library();

    await savePhotos([ALBUM], lib);

    expect(fs.moveAsync).toHaveBeenCalledWith({
      from: "file:///cache/photo-save/photo-1/photo",
      to: "file:///cache/photo-save/photo-1/photo.png",
    });
    expect(lib.saveToLibraryAsync).toHaveBeenCalledWith(
      "file:///cache/photo-save/photo-1/photo.png",
    );
  });

  it("never saves what isn't an image, whatever it's called", async () => {
    const lib = library();
    fs.downloadAsync.mockImplementation(async (_url, fileUri) => ({
      uri: fileUri,
      status: 200,
      headers: { "content-type": "text/html" },
      mimeType: null,
    }));

    await expect(
      savePhotos([ALBUM, { ...CHAT, contentType: "text/html" }], lib),
    ).resolves.toEqual({ kind: "failed" });
    expect(lib.saveToLibraryAsync).not.toHaveBeenCalled();
  });

  it("never saves a photo declared as something else, whatever the server sends", async () => {
    // The server serves image/png (beforeEach): only the declared type counts.
    const lib = library();

    await expect(
      savePhotos([{ ...CHAT, contentType: "text/html" }], lib),
    ).resolves.toEqual({ kind: "failed" });
    expect(fs.downloadAsync).not.toHaveBeenCalled();
    expect(lib.saveToLibraryAsync).not.toHaveBeenCalled();
  });

  it("stops at a no, and says when only Settings can change it", async () => {
    const asked = library({ granted: false, canAskAgain: true });
    await expect(savePhotos([CHAT], asked)).resolves.toEqual({
      kind: "denied",
    });
    expect(fs.downloadAsync).not.toHaveBeenCalled();

    const blocked = library({ granted: false, canAskAgain: false });
    await expect(savePhotos([CHAT], blocked)).resolves.toEqual({
      kind: "blocked",
    });
  });

  it("counts a partial save, and an expired link is a failure, not an error page", async () => {
    const lib = library();
    fs.downloadAsync
      .mockResolvedValueOnce({
        uri: "file:///cache/photo-save/att-1/Formal_2026.jpg",
        status: 200,
        headers: {},
        mimeType: null,
      })
      .mockResolvedValueOnce({
        uri: "file:///cache/photo-save/att-2/x.jpg",
        status: 400,
        headers: {},
        mimeType: null,
      });

    await expect(
      savePhotos([CHAT, { ...CHAT, id: "att-2", filename: "x" }], lib),
    ).resolves.toEqual({ kind: "partial", saved: 1, total: 2 });
    expect(lib.saveToLibraryAsync).toHaveBeenCalledTimes(1);
  });

  it("is unavailable on a build without the media library", async () => {
    await expect(savePhotos([CHAT], null)).resolves.toEqual({
      kind: "unavailable",
    });
  });
});

describe("saveMessage", () => {
  it("says where the photos went, and how many", () => {
    expect(saveMessage({ kind: "saved", saved: 1 }, "Photos")).toBe(
      "Saved to Photos",
    );
    expect(saveMessage({ kind: "saved", saved: 12 }, "Photos")).toBe(
      "Saved 12 photos to Photos",
    );
    expect(saveMessage({ kind: "partial", saved: 10, total: 12 })).toBe(
      "Saved 10 of 12 photos. Try again for the rest.",
    );
    expect(saveMessage({ kind: "denied" })).toBeNull();
  });
});

describe("offerPhotosSettings", () => {
  it("offers Settings, the only place a refused library can be turned back on", () => {
    const alert = vi.fn();

    offerPhotosSettings(alert);

    const [, , buttons] = alert.mock.calls[0]!;
    expect(buttons.map((button: { text: string }) => button.text)).toEqual([
      "Cancel",
      "Open Settings",
    ]);
  });
});
