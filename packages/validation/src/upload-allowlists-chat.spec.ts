import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  acceptAttribute,
  inspectUploadFile,
  isAllowedUploadExtension,
  isAllowedUploadMime,
  keptVideoSeconds,
  MAX_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_BYTES,
  uploadMimeList,
} from "./upload-allowlists";

const MIGRATION = join(
  __dirname,
  "../../../supabase/migrations/20261208092804_chat_video.sql",
);

/**
 * Chat takes the `document` kind and the `video` kind (#3478), and the `chat`
 * bucket must allow exactly those: a type a kind allows and the bucket doesn't
 * mints a URL storage then refuses, and the bucket's list is the only check on
 * the upload itself.
 */
function bucket(): { mimeTypes: string[]; fileSizeLimit: number } {
  const sql = readFileSync(MIGRATION, "utf8");
  const start = sql.indexOf("array[");
  const end = sql.indexOf("]", start);
  expect(start).toBeGreaterThan(-1);
  const limit = /file_size_limit = (\d+)/.exec(sql);
  expect(limit).not.toBeNull();
  return {
    mimeTypes: [...sql.slice(start, end).matchAll(/'([^']+)'/g)].map(
      (m) => m[1]!,
    ),
    fileSizeLimit: Number(limit![1]),
  };
}

describe("the chat bucket mirrors the document and video kinds", () => {
  it("allows exactly the two kinds' MIME types", () => {
    expect(bucket().mimeTypes.sort()).toEqual(
      [...uploadMimeList("document"), ...uploadMimeList("video")].sort(),
    );
  });

  it("holds objects to the video ceiling", () => {
    expect(bucket().fileSizeLimit).toBe(MAX_VIDEO_UPLOAD_BYTES);
  });
});

describe("the video upload kind", () => {
  it("is the three types chat plays, and nothing else", () => {
    expect([...uploadMimeList("video")].sort()).toEqual([
      "video/mp4",
      "video/quicktime",
      "video/webm",
    ]);
    expect(acceptAttribute("video")).toBe(".mp4,.mov,.webm");
    expect(isAllowedUploadMime("video", "video/x-matroska")).toBe(false);
    expect(isAllowedUploadExtension("video", "clip.avi")).toBe(false);
    expect(isAllowedUploadMime("video", "image/png")).toBe(false);
  });

  // Documents, backwork and minutes share `document`: a video there would be
  // a video on every one of them.
  it("stays out of the document kind", () => {
    for (const mime of uploadMimeList("video")) {
      expect(isAllowedUploadMime("document", mime)).toBe(false);
    }
    expect(isAllowedUploadExtension("document", "clip.mp4")).toBe(false);
  });

  it("has its own ceiling, which a caller passes: the default stays 25 MB", () => {
    const clip = {
      name: "clip.mov",
      type: "video/quicktime",
      size: MAX_UPLOAD_BYTES + 1,
    };
    expect(inspectUploadFile("video", clip)).toEqual({
      ok: false,
      reason: "size",
    });
    expect(inspectUploadFile("video", clip, MAX_VIDEO_UPLOAD_BYTES)).toEqual({
      ok: true,
      contentType: "video/quicktime",
    });
    expect(
      inspectUploadFile(
        "video",
        { ...clip, size: MAX_VIDEO_UPLOAD_BYTES + 1 },
        MAX_VIDEO_UPLOAD_BYTES,
      ),
    ).toEqual({ ok: false, reason: "size" });
  });

  it("keeps any whole number of seconds from 1 up within Postgres integer range", () => {
    expect(keptVideoSeconds(1)).toBe(1);
    expect(keptVideoSeconds(600)).toBe(600);
    expect(keptVideoSeconds(2_147_483_647)).toBe(2_147_483_647);
    expect(keptVideoSeconds(2_147_483_648)).toBeNull();
    expect(keptVideoSeconds(0)).toBeNull();
    expect(keptVideoSeconds(-5)).toBeNull();
    expect(keptVideoSeconds(41.5)).toBeNull();
    expect(keptVideoSeconds("600")).toBeNull();
  });
});
