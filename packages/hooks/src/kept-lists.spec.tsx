// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { GateOpenProvider } from "./kept-gate";
import {
  hasCover,
  keptAlbums,
  keptDocuments,
  keptStars,
  stillAlbums,
  stillDocuments,
} from "./kept-lists";
import { useStillList } from "./still-list";
import { buildResourceIndex } from "./resources-browse";
import {
  documentRow,
  driveCopy,
  driveFolder,
  folderRow,
  minutesDocument,
  resetResourceRowIds,
} from "./resources-fixtures";
import { resourcesTop, type ResourcesTop } from "./resources-view";

/** The whole library, and the few files its first page is read with. */
function library() {
  const folders = [
    folderRow("House", { my_level: "manage", my_can_add: true }),
    driveFolder("Chapter files"),
    driveFolder("Chapter files / Committees"),
    driveFolder("Chapter files / Committees / Stewardship"),
    driveFolder("Chapter files / Committees / Stewardship / Fall", {
      pinned_at: "2026-11-05T00:00:00Z",
    }),
    driveFolder("Chapter files / Committees / Social"),
    folderRow("Minutes", { minutes_series_key: "root" }),
    folderRow("Minutes / Exec", { minutes_series_key: "exec" }),
  ];
  const documents = [
    documentRow("Bylaws", { pinned_at: "2026-11-02T00:00:00Z" }),
    documentRow("Loose photo", {
      content_type: null,
      storage_path: "chapter-1/private-name.HEIC",
    }),
    documentRow("Lease", {
      folder: "House",
      pinned_at: "2026-11-03T00:00:00Z",
    }),
    driveCopy(
      "Budget",
      "Chapter files / Committees / Stewardship",
      "2026-12-01T00:00:00Z",
      {
        pinned_at: "2026-11-04T00:00:00Z",
      },
    ),
    minutesDocument("m-1", "Minutes / Exec", {
      event_name: "Exec",
      event_start_time: "2026-12-06T23:00:00Z",
    }),
  ];
  return { folders, documents };
}

/** A first page as a member reads it: each row's words, marks and counts. */
function seen(top: ResourcesTop) {
  const row = (one: ResourcesTop["first"][number]) =>
    one.type === "folder"
      ? ["folder", one.place.key, one.pinned, one.place.facts]
      : [
          "file",
          one.doc.id,
          one.doc.title,
          one.doc.content_type,
          one.where,
          one.pinned,
        ];
  return {
    first: top.first.map(row),
    starred: top.starred.map(row),
    groups: top.groups.map((group) => ({
      name: group.place.key,
      facts: group.place.facts,
    })),
  };
}

beforeEach(resetResourceRowIds);

describe("Resources, as a device keeps it", () => {
  it("draws the first page the live answer draws", () => {
    const live = library();
    const kept = keptDocuments(JSON.parse(JSON.stringify(live)))!;
    const still = stillDocuments(JSON.parse(JSON.stringify(kept)));
    const stars = {
      folder_ids: [live.folders[3]!.id],
      document_ids: [live.documents[4]!.id],
    };
    const page = (rows: ReturnType<typeof library>) =>
      seen(
        resourcesTop(
          buildResourceIndex(rows.folders, rows.documents),
          keptStars(stars),
          { meetingsApart: true },
        ),
      );
    expect(page(still as never)).toEqual(page(live));
  });

  it("keeps no folder the page doesn't name", () => {
    const kept = keptDocuments(library())!;
    expect(kept.folders.map((folder) => folder.name)).not.toContain(
      "Chapter files / Committees / Social",
    );
  });

  it("keeps no way to a file, who added it, or who may see or change a thing", () => {
    const words = JSON.stringify(keptDocuments(library()));
    for (const word of [
      "private-name",
      "chapter-1",
      "user-uploader",
      "drive.google.com",
      "tier:officers",
      "manage",
    ])
      expect(words).not.toContain(word);
  });

  it("offers no change from a kept row", () => {
    const { folders } = stillDocuments(keptDocuments(library())!);
    expect(folders.every((folder) => folder.my_level === "view")).toBe(true);
    expect(folders.some((folder) => folder.my_can_add)).toBe(false);
  });

  it("keeps nothing of an answer that isn't the library", () => {
    for (const odd of [null, undefined, [], { folders: [] }, "down"])
      expect(keptDocuments(odd)).toBeUndefined();
    expect(keptStars({ folder_ids: [] })).toBeUndefined();
    expect(keptAlbums({})).toBeUndefined();
  });
});

describe("Photos, as a device keeps it", () => {
  const album = {
    id: "a",
    title: "Spring formal",
    photo_count: 12,
    limited_to: { id: "c-1", name: "exec" },
    cover: { id: "p", url: "https://signed/photo" },
    cover_photo_id: "p",
    cover_focus: null,
    can_edit: true,
    created_by: "user-1",
  };

  it("keeps an album's words and whether a cover is to come, never the photo", () => {
    const kept = keptAlbums([album, { ...album, id: "b", cover: null }])!;
    expect(JSON.stringify(kept)).not.toMatch(/signed|user-1|can_edit/);
    const still = stillAlbums(kept);
    expect(still[0]).toMatchObject({
      title: "Spring formal",
      photo_count: 12,
      limited_to: { name: "exec" },
      cover: null,
      can_edit: false,
    });
    expect(still.map(hasCover)).toEqual([true, false]);
  });
});

describe("useStillList", () => {
  const refetch = vi.fn();
  const out = {
    data: undefined as unknown,
    error: null as unknown,
    isError: false,
    isFetching: true,
    refetch,
  };
  const down = {
    ...out,
    isError: true,
    isFetching: false,
    error: { statusCode: 503, message: "down" },
  };
  const read = (
    query: typeof out,
    open = true,
    kept: string[] | null = ["a"],
  ) =>
    renderHook(() => useStillList(query, kept), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <GateOpenProvider value={open}>{children}</GateOpenProvider>
      ),
    }).result.current;

  it("draws the kept list until the read is in", () => {
    expect(read(out)).toEqual({ still: ["a"], unread: null });
    expect(read({ ...out, data: [] })).toEqual({ still: null, unread: null });
    expect(read(out, true, null)).toEqual({ still: null, unread: null });
  });

  it("keeps the list up when the read fails, with Try again", () => {
    const { still, unread } = read(down);
    expect(still).toEqual(["a"]);
    unread!.retry();
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("takes the list down when the server refuses it", () => {
    expect(
      read({ ...down, error: { statusCode: 403, message: "no" } }).still,
    ).toBeNull();
  });

  it("leaves a failure to the gate until the access check passes", () => {
    expect(read(down, false)).toEqual({ still: ["a"], unread: null });
  });
});
