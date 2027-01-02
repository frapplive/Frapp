import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_BYTES,
  isAllowedUploadMime,
  isWithinUploadSizeLimit,
  uploadMimeList,
} from "./upload-allowlists";

/**
 * An upload kind with a bucket of its own must agree with that bucket.
 *
 * Drift here is not cosmetic in either direction: a type in the TypeScript
 * list but not the bucket lets the API mint a signed URL for an upload storage
 * then rejects, with an error nobody can act on, and a type in the bucket but
 * not here is a file the app refuses for no reason anyone can see.
 */
function bucketMimeTypes(migration: string): string[] {
  const sql = readFileSync(
    join(__dirname, "../../../supabase/migrations", migration),
    "utf8",
  );
  const start = sql.indexOf("array[");
  const end = sql.indexOf("]", start);
  expect(start).toBeGreaterThan(-1);
  return [...sql.slice(start, end).matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

describe("backwork upload kind mirrors the backwork bucket", () => {
  it("allows exactly the bucket's MIME types", () => {
    expect([...uploadMimeList("backwork")].sort()).toEqual(
      bucketMimeTypes("20270102010318_backwork_upload_sort.sql").sort(),
    );
  });
});

const ARCHIVE = "20260823124000_chat_archive_bucket.sql";

describe("archive upload kind mirrors the chat-archive bucket", () => {
  it("allows exactly the bucket's MIME types", () => {
    expect([...uploadMimeList("archive")].sort()).toEqual(
      bucketMimeTypes(ARCHIVE).sort(),
    );
  });

  it("never allows SVG, which is script-bearing markup", () => {
    // Blocked on every other upload surface in the repo; an archive is not a
    // reason to make an exception.
    expect(bucketMimeTypes(ARCHIVE)).not.toContain("image/svg+xml");
    expect(isAllowedUploadMime("archive", "image/svg+xml")).toBe(false);
  });

  it("accepts the media a Discord export carries and live chat does not", () => {
    for (const mime of ["video/mp4", "audio/mpeg", "image/heic"]) {
      expect(isAllowedUploadMime("archive", mime)).toBe(true);
      expect(isAllowedUploadMime("document", mime)).toBe(false);
    }
  });
});

// The archive's own size ceilings are the API's (#3268):
// `apps/api/src/domain/constants/discord-archive-limits.spec.ts`.
describe("archive uploads stay off the member-upload ceiling", () => {
  it("does not raise the limit for ordinary uploads", () => {
    // Widening `document` to cover a one-off import would raise the ceiling on
    // every member upload in the product — the trade the bucket migration
    // explicitly rejected.
    expect(MAX_UPLOAD_BYTES).toBe(25 * 1024 * 1024);
    expect(isWithinUploadSizeLimit(MAX_UPLOAD_BYTES + 1)).toBe(false);
  });
});
