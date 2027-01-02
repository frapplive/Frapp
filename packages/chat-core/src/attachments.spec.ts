import { describe, expect, it } from "vitest";
import { isAllowedUploadMime } from "@repo/validation";
import {
  isPlayableVideo,
  playableVideoExtension,
  isViewableImage,
  viewableImageExtension,
  nextUploadProgress,
  maybeSeeThrough,
  photoToCopy,
} from "./attachments";

describe("isViewableImage", () => {
  it.each(["image/jpeg", "image/png", "image/gif", "image/webp", "image/bmp"])(
    "draws %s",
    (type) => {
      expect(isViewableImage(type)).toBe(true);
    },
  );

  it("reads the base type, whatever its case or parameters", () => {
    expect(isViewableImage("IMAGE/PNG")).toBe(true);
    expect(isViewableImage("image/jpeg; charset=binary")).toBe(true);
  });

  it.each([
    // No upload path accepts one, and it stays a download row if a row has it.
    "image/svg+xml",
    // Imported Discord media (the `archive` kind), which most browsers can't draw.
    "image/tiff",
    "image/heic",
    // Archive-only, and Android decodes it only from Android 12.
    "image/avif",
    "application/pdf",
    "text/html",
    "",
  ])("keeps %s a file row", (type) => {
    expect(isViewableImage(type)).toBe(false);
  });

  it("keeps a null type a file row, since the column is nullable", () => {
    expect(isViewableImage(null)).toBe(false);
  });
});

describe("isPlayableVideo", () => {
  it.each(["video/mp4", "video/quicktime", "video/webm", "VIDEO/MP4"])(
    "plays %s",
    (type) => {
      expect(isPlayableVideo(type)).toBe(true);
    },
  );

  it.each([
    // Imported Discord media no browser and neither phone plays.
    "video/x-msvideo",
    "video/x-matroska",
    "image/gif",
    "application/pdf",
    "",
  ])("keeps %s a file row", (type) => {
    expect(isPlayableVideo(type)).toBe(false);
  });

  it("keeps a null type a file row", () => {
    expect(isPlayableVideo(null)).toBe(false);
  });
});

describe("playableVideoExtension", () => {
  it("follows the declared type, whatever its case or parameters", () => {
    expect(playableVideoExtension("video/mp4")).toBe("mp4");
    expect(playableVideoExtension("VIDEO/QuickTime")).toBe("mov");
    expect(playableVideoExtension("video/webm; codecs=vp9")).toBe("webm");
  });

  it("has none for what no client plays", () => {
    expect(playableVideoExtension("video/x-matroska")).toBeNull();
    expect(playableVideoExtension("image/jpeg")).toBeNull();
    expect(playableVideoExtension(null)).toBeNull();
  });
});

describe("viewableImageExtension", () => {
  it("follows the declared type, whatever its case or parameters", () => {
    expect(viewableImageExtension("image/jpeg")).toBe("jpg");
    expect(viewableImageExtension("IMAGE/PNG; charset=binary")).toBe("png");
  });

  it("has none for a type that isn't a viewable image", () => {
    expect(viewableImageExtension("text/html")).toBeNull();
    expect(viewableImageExtension("image/svg+xml")).toBeNull();
    expect(viewableImageExtension(null)).toBeNull();
  });
});

// The API stamps every `image/` attachment of a send as a photo
// (`attachmentMetadataOf`, #3879), and readers reserve a photo's box for it
// while the attachments read is out. That only holds while every image live
// chat accepts is one the clients draw inline: an image type added to
// `document` that they don't would reserve a photo box, then draw a file row.
describe("live chat's image uploads", () => {
  it("are all images the clients draw inline", () => {
    // Every image type a phone or browser might hand the composer.
    const images = [
      "image/jpeg",
      "image/png",
      "image/gif",
      "image/webp",
      "image/bmp",
      "image/tiff",
      "image/avif",
      "image/heic",
      "image/heif",
      "image/jxl",
      "image/svg+xml",
      "image/x-icon",
    ].filter((mime) => isAllowedUploadMime("document", mime));
    expect(images.length).toBeGreaterThan(0);
    for (const mime of images) expect(isViewableImage(mime)).toBe(true);
  });
});

describe("photoToCopy (#8634)", () => {
  const photo = (id: string) => ({
    id,
    filename: `${id}.jpg`,
    contentType: "image/jpeg",
    url: `https://storage.example.test/${id}`,
    previewUrl: null,
  });

  it("is a message's only photo, pressed or not", () => {
    expect(photoToCopy([photo("a")], null)?.id).toBe("a");
    expect(photoToCopy([photo("a")], "a")?.id).toBe("a");
  });

  it("is the one pressed of several, and none when none was", () => {
    const photos = [photo("a"), photo("b")];
    expect(photoToCopy(photos, "b")?.id).toBe("b");
    expect(photoToCopy(photos, null)).toBeNull();
    expect(photoToCopy(photos, "a file")).toBeNull();
    expect(photoToCopy([], null)).toBeNull();
  });

  it("is none on a video or a document, even beside a message's only photo", () => {
    expect(photoToCopy([photo("a")], "a video")).toBeNull();
  });
});

describe("maybeSeeThrough", () => {
  it("is a PNG, WebP or GIF, however its type is written, and not a photograph", () => {
    expect(maybeSeeThrough("image/png")).toBe(true);
    expect(maybeSeeThrough("IMAGE/WEBP; charset=binary")).toBe(true);
    expect(maybeSeeThrough("image/gif")).toBe(true);
    expect(maybeSeeThrough("image/jpeg")).toBe(false);
    expect(maybeSeeThrough(null)).toBe(false);
  });
});

describe("nextUploadProgress", () => {
  it("draws a step a member can see, skips a smaller one, and always draws the end", () => {
    expect(nextUploadProgress(0, 0.4)).toBe(0.4);
    expect(nextUploadProgress(0.4, 0.41)).toBeNull();
    expect(nextUploadProgress(0.98, 1)).toBe(1);
    expect(nextUploadProgress(0.5, 1.2)).toBe(1);
    expect(nextUploadProgress(0, -1)).toBeNull();
  });

  it("draws an upload that started over from where it is now", () => {
    expect(nextUploadProgress(0.8, 0)).toBe(0);
    expect(nextUploadProgress(0, 0.1)).toBe(0.1);
  });
});
