import * as FileSystem from "expo-file-system/legacy";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MediaLibraryModule } from "./media-library";
import { jpegExif, jpegWithExif } from "@repo/validation";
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
      expect.stringMatching(
        /^file:\/\/\/cache\/photo-save\/att-1-\d+\/Formal_2026\.jpg$/,
      ),
    );
  });

  it("names a photo with no declared type by the type the server sent", async () => {
    const lib = library();

    await savePhotos([ALBUM], lib);

    const [{ from, to }] = fs.moveAsync.mock.calls.at(-1)!;
    expect(from).toMatch(/^file:\/\/\/cache\/photo-save\/photo-1-\d+\/photo$/);
    expect(to).toBe(`${from}.png`);
    expect(lib.saveToLibraryAsync).toHaveBeenCalledWith(to);
  });

  it("downloads each save of one photo to its own file, so two at once never collide", async () => {
    const lib = library();

    await Promise.all([savePhotos([CHAT], lib), savePhotos([CHAT], lib)]);

    const files = fs.moveAsync.mock.calls.map(([{ to }]) => to);
    expect(files).toHaveLength(2);
    expect(new Set(files).size).toBe(2);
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

  it("saves a chat video under its declared type's name, asking for the same access", async () => {
    const lib = library();

    await expect(
      savePhotos(
        [
          {
            ...CHAT,
            filename: "formal.html",
            contentType: "video/quicktime",
            sentAt: "2026-12-04T18:00:00Z",
          },
        ],
        lib,
      ),
    ).resolves.toEqual({ kind: "saved", saved: 1 });
    expect(lib.requestPermissionsAsync).toHaveBeenCalledWith(true);
    expect(lib.saveToLibraryAsync).toHaveBeenCalledTimes(1);
    expect(vi.mocked(lib.saveToLibraryAsync).mock.calls[0]![0]).toMatch(
      /\/formal\.mov$/,
    );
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

describe("savePhotos: the photo's date (#7567)", () => {
  const BARE = Uint8Array.from([
    0xff, 0xd8, 0xff, 0xdb, 0x00, 0x03, 0x00, 0xff, 0xda, 0x00, 0x02, 0x12,
    0xff, 0xd9,
  ]);
  const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
  const bytesOf = (text: string) =>
    Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

  it("writes the sent time into a JPEG that records no capture time", async () => {
    fs.readAsStringAsync.mockResolvedValueOnce(b64(BARE));
    const lib = library();
    const sentAt = new Date(2025, 5, 1, 14, 30, 5).toISOString();

    await savePhotos([{ ...CHAT, sentAt }], lib);

    const [uri, written] = fs.writeAsStringAsync.mock.calls.at(-1)!;
    expect(uri).toMatch(
      /^file:\/\/\/cache\/photo-save\/att-1-\d+\/Formal_2026\.jpg$/,
    );
    expect(jpegExif(bytesOf(written))?.taken?.dateTime).toBe(
      "2025:06:01 14:30:05",
    );
    // Written before the library copies it.
    expect(fs.writeAsStringAsync.mock.invocationCallOrder.at(-1)!).toBeLessThan(
      lib.saveToLibraryAsync.mock.invocationCallOrder[0]!,
    );
  });

  it("keeps a JPEG's own capture time", async () => {
    const dated = jpegWithExif(BARE, 1, { dateTime: "2020:01:01 00:00:00" })!;
    fs.readAsStringAsync.mockResolvedValueOnce(b64(dated));
    await savePhotos(
      [{ ...CHAT, sentAt: "2025-06-01T12:00:00.000Z" }],
      library(),
    );
    expect(fs.writeAsStringAsync).not.toHaveBeenCalled();
  });

  it("writes nothing without a sent time, or for a PNG", async () => {
    await savePhotos([CHAT], library());
    await savePhotos(
      [{ ...CHAT, contentType: "image/png", sentAt: "2025-06-01T12:00:00Z" }],
      library(),
    );
    expect(fs.readAsStringAsync).not.toHaveBeenCalled();
  });
});
