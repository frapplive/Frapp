import { describe, expect, it } from "vitest";
import {
  directoryTile,
  photosTile,
  recruitmentTile,
  resourcesTile,
} from "./chapter-tiles";
import type { PhotoAlbumSummary } from "./use-photo-albums";
import type { RushPipelineCandidate } from "./use-rush-pipeline";

const member = (display_name: string, more: object = {}) => ({
  user_id: display_name,
  display_name,
  avatar_url: null as string | null,
  is_alumni: false,
  ...more,
});

describe("the Chapter tab's tiles (#9142)", () => {
  it("says nothing while a read is out, and calls no place empty", () => {
    for (const tile of [
      directoryTile(undefined),
      resourcesTile(undefined),
      photosTile(undefined),
      recruitmentTile(undefined, "2026-12-25"),
    ])
      expect([tile.line, tile.empty]).toEqual([undefined, false]);
  });

  it("counts members and alumni apart, with photos in front", () => {
    const tile = directoryTile([
      member("Ana"),
      member("Zoe", { avatar_url: "z.jpg" }),
      member("Old", { is_alumni: true }),
    ]);
    expect(tile.line).toBe("2 members, 1 alumni");
    expect(tile.faces.map((face) => face.display_name)).toEqual(["Zoe", "Ana"]);
  });

  it("is empty with only the one who started it", () => {
    expect(directoryTile([member("Ana")])).toMatchObject({
      line: "1 member",
      empty: true,
    });
  });

  it("names the document that changed last", () => {
    const doc = (title: string, created_at: string, more: object = {}) => ({
      title,
      created_at,
      ...more,
    });
    expect(
      resourcesTile([
        doc("Bylaws", "2026-12-01T00:00:00Z", {
          drive_modified_at: "2026-12-20T00:00:00Z",
        }),
        doc("Budget", "2026-12-10T00:00:00Z"),
      ]).line,
    ).toBe("Bylaws");
    expect(resourcesTile([])).toEqual({ line: undefined, empty: true });
  });

  it("names the newest album, and shows covers from those that have one", () => {
    const album = (id: string, cover: boolean) =>
      ({
        id,
        title: `Album ${id}`,
        photo_count: 48,
        cover: cover ? { url: id } : null,
        cover_photo_id: cover ? `photo-${id}` : null,
      }) as unknown as PhotoAlbumSummary;
    const tile = photosTile([
      album("a", false),
      album("b", true),
      album("c", true),
      album("d", true),
    ]);
    expect(tile.line).toBe("Album a, 48 photos");
    expect(tile.prints.map((print) => print.id)).toEqual([
      "photo-b",
      "photo-c",
    ]);
  });

  it("counts who is still open, and whose follow-up is due", () => {
    const one = (more: object = {}) =>
      ({
        closed_reason: null,
        bid_state: null,
        follow_up_on: null,
        ...more,
      }) as unknown as RushPipelineCandidate;
    const tile = recruitmentTile(
      [
        one({ follow_up_on: "2026-12-24" }),
        one({ follow_up_on: "2026-12-30" }),
        one({ closed_reason: "withdrew", follow_up_on: "2026-12-01" }),
      ],
      "2026-12-25",
    );
    expect(tile.line).toBe("2 prospects, 1 to follow up");
    expect(tile.toFollowUp).toBe(1);
    expect(recruitmentTile([one()], "2026-12-25").line).toBe("1 prospect");
  });
});
