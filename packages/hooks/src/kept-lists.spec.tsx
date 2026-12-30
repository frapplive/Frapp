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

  it("keeps no older meeting's minutes, and no file with its own readers that isn't on the page", () => {
    const live = library();
    live.documents.push(
      // Newest first: the page draws the last few under the Minutes folder.
      ...["11", "10", "09", "08", "07"].map((month) =>
        minutesDocument(
          `m-${month}`,
          "Minutes / Exec",
          {
            event_name: `The meeting of month ${month}`,
            event_start_time: `2026-${month}-06T23:00:00Z`,
          },
          { created_at: `2026-${month}-07T01:00:00Z` },
        ),
      ),
      ...["One", "Two", "Three", "Four"].map((title, at) =>
        documentRow(`House ${title}`, {
          folder: "House",
          created_at: `2026-11-0${9 - at}T00:00:00Z`,
          who_can_see: ["role:treasurer"],
        }),
      ),
    );
    const kept = keptDocuments(live)!.documents;
    // The page draws the last few changed under each folder.
    const page = (rows: { folders: unknown[]; documents: unknown[] }) =>
      seen(
        resourcesTop(
          buildResourceIndex(rows.folders as never, rows.documents as never),
          null,
          { meetingsApart: true },
        ),
      ).groups;
    const titles = kept.map((file) => file.title);
    expect(titles).toContain("House One");
    expect(titles).not.toContain("House Four");
    expect(kept.map((file) => file.meeting_id)).toContain("m-1");
    expect(kept.map((file) => file.meeting_id)).not.toContain("m-07");
    expect(page(stillDocuments(keptDocuments(live)!))).toEqual(page(live));
  });

  it("keeps no way to a file, who added it, or who may see or change a thing", () => {
    const words = JSON.stringify(keptDocuments(library()));
    for (const word of [
      "private-name",
      "chapter-1",
      "user-uploader",
      "drive.google.com",
      "drive-Budget",
      "drive-folder-",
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
    fetchStatus: "fetching",
    refetch,
  };
  const down = {
    ...out,
    isError: true,
    isFetching: false,
    fetchStatus: "idle",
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
    const none = { still: null, unread: null, stuck: false };
    expect(read(out)).toEqual({ still: ["a"], unread: null, stuck: false });
    expect(read({ ...out, data: [] })).toEqual(none);
    expect(read(out, true, null)).toEqual(none);
  });

  it("keeps the list up when the read fails, with Try again", () => {
    const { still, unread, stuck } = read(down);
    expect(still).toEqual(["a"]);
    expect(stuck).toBe(true);
    unread!.retry();
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("says the list may be all there is with no connection", () => {
    expect(read({ ...out, fetchStatus: "paused" })).toEqual({
      still: ["a"],
      unread: null,
      stuck: true,
    });
  });

  it("takes a refused list down, and keeps it down while it is asked for again", () => {
    const kept = ["a"];
    const no = { ...down, error: { statusCode: 403, message: "no" } };
    expect(read(no, true, kept).still).toBeNull();
    expect(read(out, true, kept).still).toBeNull();
    expect(read(down, true, kept).still).toBeNull();
    // Another chapter's, or a later launch's, is its own list.
    expect(read(out, true, ["b"]).still).toEqual(["b"]);
  });

  it("leaves a failure to the gate until the access check passes", () => {
    expect(read(down, false)).toEqual({
      still: ["a"],
      unread: null,
      stuck: true,
    });
  });
});
