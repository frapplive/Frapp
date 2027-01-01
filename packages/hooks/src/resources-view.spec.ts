import { describe, expect, it } from "vitest";
import { buildFindResults } from "./find-results";
import { fileMenu } from "./resource-menu";
import {
  buildResourceIndex,
  prepareResourceSearch,
  searchResources,
} from "./resources-browse";
import {
  documentRow,
  driveCopy,
  driveFolder,
  folderRow,
  recordingMinutesRow,
  resourcesDataFixture,
} from "./resources-fixtures";
import {
  isResourcesDayOne,
  menuFolderOf,
  placeAudience,
  placeFromParam,
  renamedFolderName,
  mayUploadHere,
  movableFiles,
  resourcesTop,
  type ResourcesIndex,
  type ResourcesTopRow,
} from "./resources-view";

/** Noon, so a day's arithmetic never crosses midnight in any zone. */
const NOW = new Date(2026, 11, 8, 12, 0, 0);

/** A library shaped like R4Docs': one Drive under its wrapper, and Minutes. */
function library() {
  const folders = [
    driveFolder("Chapter files"),
    driveFolder("Chapter files / Committees"),
    driveFolder("Chapter files / Committees / Stewardship"),
    driveFolder("Chapter files / Chapter-Wide", {
      pinned_at: "2026-11-02T00:00:00Z",
    }),
    folderRow("Minutes", { minutes_series_key: "root" }),
  ];
  const documents = [
    driveCopy(
      "F26 Stewardship Transactions",
      "Chapter files / Committees / Stewardship",
      new Date(2026, 11, 7, 12).toISOString(),
      { content_type: "application/vnd.ms-excel" },
    ),
    driveCopy(
      "House rules",
      "Chapter files / Chapter-Wide",
      "2025-04-01T00:00:00Z",
      {
        pinned_at: "2026-11-03T00:00:00Z",
      },
    ),
    driveCopy(
      "Chapter bylaws",
      "Chapter files / Chapter-Wide",
      "2025-04-01T00:00:00Z",
      {
        pinned_at: "2026-11-01T00:00:00Z",
      },
    ),
    recordingMinutesRow(),
  ];
  return { folders, documents, index: buildResourceIndex(folders, documents) };
}

const names = (rows: readonly ResourcesTopRow[]) =>
  rows.map((row) => (row.type === "folder" ? row.place.label : row.doc.title));

/** The page's files, under its last meeting unless told there is none. */
const topOf = (
  index: ResourcesIndex,
  stars?: Parameters<typeof resourcesTop>[1],
  meetingsApart = true,
) => resourcesTop(index, stars, { meetingsApart });

describe("resourcesTop", () => {
  it("leads with what is pinned, each oldest pin first", () => {
    const { first } = topOf(library().index);
    expect(names(first)).toEqual(["Chapter bylaws", "House rules"]);
    expect(first.every((row) => row.pinned)).toBe(true);
    const [bylaws] = first;
    expect(bylaws?.type === "file" && bylaws.where).toBe("Chapter-Wide");
  });

  it("puts a pinned folder first of the folders, and one inside another over them", () => {
    const { folders, documents, index } = library();
    expect(
      topOf(index).groups.map(({ place, pinned }) => [place.label, pinned]),
    ).toEqual([
      ["Chapter-Wide", true],
      ["Committees", false],
    ]);
    const deeper = buildResourceIndex(
      folders.map((folder) =>
        folder.name.endsWith("Stewardship")
          ? { ...folder, pinned_at: "2026-11-05T00:00:00Z" }
          : folder,
      ),
      documents,
    );
    expect(names(topOf(deeper).first)[0]).toBe("Stewardship");
  });

  it("lists the files in no folder after them, the last changed first", () => {
    const { folders, documents } = library();
    const loose = [
      driveCopy("Old map", "", "2025-01-01T00:00:00Z", { folder: null }),
      driveCopy("New map", "", "2026-12-01T00:00:00Z", { folder: null }),
    ];
    const index = buildResourceIndex(folders, [...documents, ...loose]);
    expect(names(topOf(index).first)).toEqual([
      "Chapter bylaws",
      "House rules",
      "New map",
      "Old map",
    ]);
  });

  it("lists your own stars, folders first, and never what is pinned", () => {
    const { index } = library();
    const id = (title: string) =>
      index.documents.find((doc) => doc.title === title)!.id;
    const stewardship = index.byFolderName.get(
      "Chapter files / Committees / Stewardship",
    )!;
    const top = topOf(index, {
      folder_ids: [stewardship.folder!.id],
      document_ids: [id("F26 Stewardship Transactions"), id("Chapter bylaws")],
    });
    expect(names(top.starred)).toEqual([
      "Stewardship",
      "F26 Stewardship Transactions",
    ]);
    expect(topOf(index).starred).toEqual([]);
  });

  it("shows a folder's last three, from anywhere in it, saying where inside", () => {
    const { folders, documents } = library();
    const flyers = Array.from({ length: 4 }, (_, at) =>
      driveCopy(
        `Flyer ${at + 1}`,
        "Chapter files / Committees",
        `2026-11-0${at + 1}T12:00:00Z`,
      ),
    );
    const index = buildResourceIndex(folders, [...documents, ...flyers]);
    const committees = topOf(index).groups.find(
      ({ place }) => place.label === "Committees",
    )!;
    expect(
      committees.files.map(({ doc, where }) => [doc.title, where]),
    ).toEqual([
      ["F26 Stewardship Transactions", "Stewardship"],
      ["Flyer 4", null],
      ["Flyer 3", null],
    ]);
    expect(committees.all).toBe(5);
    // With nothing left out there is no row to see the rest.
    const [wide] = topOf(library().index).groups;
    expect(wide?.all).toBeNull();
  });

  it("counts every file but the minutes, whose folder is the meetings' page", () => {
    const top = topOf(library().index);
    expect(top.count).toBe(3);
    expect(top.groups.map(({ place }) => place.label)).not.toContain("Minutes");
  });

  it("keeps the Minutes folder with the others while no meeting leads to it", () => {
    const top = topOf(library().index, null, false);
    expect(top.count).toBe(4);
    expect(top.groups.map(({ place }) => place.label)).toContain("Minutes");
  });

  it("lists a pinned Minutes folder with what is pinned", () => {
    const { folders, documents } = library();
    const index = buildResourceIndex(
      folders.map((folder) =>
        folder.name === "Minutes"
          ? { ...folder, pinned_at: "2026-10-01T00:00:00Z" }
          : folder,
      ),
      documents,
    );
    expect(names(topOf(index).first)[0]).toBe("Minutes");
    // On its own it is the first of the folders instead, never both.
    const alone = topOf(index, null, false);
    expect(names(alone.first)).not.toContain("Minutes");
    expect(alone.groups[0]?.place.label).toBe("Minutes");
  });
});

describe("a member's view", () => {
  it("shows only what the member's lists give them", () => {
    // The Drive is shared with officers only, so a member's lists hold
    // Minutes alone.
    const { folders, documents } = library();
    const index = buildResourceIndex(
      folders.filter((folder) => folder.name === "Minutes"),
      documents.filter((doc) => doc.folder === "Minutes"),
    );
    expect(topOf(index)).toEqual({
      count: 0,
      first: [],
      starred: [],
      groups: [],
    });
    expect(isResourcesDayOne(index)).toBe(false);
  });
});

describe("placeFromParam", () => {
  it("reads a place's key, a folder's full name, and the gap row", () => {
    const { index } = library();
    const committees = index.byFolderName.get("Chapter files / Committees")!;
    expect(placeFromParam(index, committees.key)).toBe(committees);
    // A link from before the new look names the folder in full.
    expect(placeFromParam(index, "Chapter files / Committees")).toBe(
      committees,
    );
  });

  it("is the top for no folder and for the skipped wrapper", () => {
    const { index } = library();
    expect(placeFromParam(index, null)).toBeUndefined();
    expect(placeFromParam(index, "")).toBeUndefined();
    expect(placeFromParam(index, index.wrapper!.id)).toBeUndefined();
  });

  it("reads today's No folder address as the top", () => {
    const { index } = library();
    expect(placeFromParam(index, " ")).toBeUndefined();
  });

  it("is null for a folder this member doesn't have", () => {
    const { index } = library();
    expect(placeFromParam(index, "folder-gone")).toBeNull();
  });

  it("opens the … row by its gap key", () => {
    const folders = [
      driveFolder("Chapter files"),
      driveFolder("Chapter files / Old"),
      driveFolder("Chapter files / Old / … / 2019 / Flyers"),
    ];
    const index = buildResourceIndex(folders, []);
    const gap = placeFromParam(index, `gap:${folders[1]!.id}`);
    expect(gap?.folder).toBeNull();
    expect(gap?.folders.map((place) => place.label)).toEqual(["2019 / Flyers"]);
  });
});

describe("day one (R4Empty, R4Phones3)", () => {
  it("is day one only with no file and no folder", () => {
    expect(isResourcesDayOne(buildResourceIndex([], []))).toBe(true);
    expect(isResourcesDayOne(buildResourceIndex([folderRow("Rush")], []))).toBe(
      false,
    );
  });

  it("lets someone add to a folder that takes their files, and not on a Late plan", () => {
    const at = (my_can_add: boolean) =>
      ({ folder: folderRow("Rush", { my_can_add }) }) as never;
    const viewer = { userId: "u", manages: true, uploads: true };
    expect(mayUploadHere(at(true), viewer)).toBe(true);
    expect(mayUploadHere(at(false), viewer)).toBe(false);
    expect(mayUploadHere({ folder: null } as never, viewer)).toBe(false);
    expect(mayUploadHere(at(true), { ...viewer, readOnly: true })).toBe(false);
  });
});

describe("renamedFolderName", () => {
  it("keeps the path above and changes only the folder's own name", () => {
    const { index } = library();
    const stewardship = index.byFolderName.get(
      "Chapter files / Committees / Stewardship",
    )!;
    expect(renamedFolderName(stewardship, "Treasury")).toBe(
      "Chapter files / Committees / Treasury",
    );
    const minutes = index.byFolderName.get("Minutes")!;
    expect(renamedFolderName(minutes, "Meeting notes")).toBe("Meeting notes");
  });
});

describe("fileMenu on the phone (R4Phones2)", () => {
  it("drops Open, since a tap opens, and says Save or share for Download", () => {
    const { index, documents } = library();
    const sheet = documents[0]!;
    const viewer = { userId: "u", manages: true, uploads: true };
    // As the API answers a documents manager: Can manage on every folder.
    const folder = {
      ...menuFolderOf(index, sheet)!,
      my_level: "manage" as const,
    };
    const args = { folder, folders: null, viewer };
    const web = fileMenu(sheet, args).map((row) => row.label);
    const phone = fileMenu(sheet, { ...args, platform: "phone" }).map(
      (row) => row.label,
    );
    expect(web[0]).toBe("Open");
    expect(phone).toEqual([
      "Open in Google Drive",
      "Save or share",
      "Copy link",
      "Send in chat",
      "Details",
      "Rename in Google Drive",
      "Pin for the chapter",
      "Permissions",
    ]);
  });
});

describe("Find's Documents group (3C4)", () => {
  it("lists matching files with their kind, where and when, opening the folder", () => {
    const { index } = library();
    const rows = searchResources(
      index,
      prepareResourceSearch(index.documents),
      "stewardship",
    );
    const results = buildFindResults({
      query: "stewardship",
      filter: "All",
      channels: [],
      payload: undefined,
      documents: rows,
      now: NOW,
    });
    const documents = results.filter((result) => result.group === "Documents");
    expect(documents).toEqual([
      {
        id: `document-${rows[0]!.doc.id}`,
        group: "Documents",
        label: "F26 Stewardship Transactions",
        hint: "Sheet · Committees / Stewardship · Yesterday",
        target: {
          type: "document",
          documentId: rows[0]!.doc.id,
          placeKey: index.byFolderName.get(
            "Chapter files / Committees / Stewardship",
          )!.key,
        },
      },
    ]);
  });

  it("lists no Documents group without files, or when it is hidden", () => {
    const { index } = library();
    const rows = searchResources(
      index,
      prepareResourceSearch(index.documents),
      "bylaws",
    );
    const base = {
      query: "bylaws",
      filter: "All" as const,
      channels: [],
      payload: undefined,
      now: NOW,
    };
    expect(buildFindResults(base)).toEqual([]);
    expect(
      buildFindResults({
        ...base,
        documents: rows,
        hiddenGroups: new Set(["Documents"] as const),
      }),
    ).toEqual([]);
  });
});

describe("who sees what", () => {
  const audience = (list: readonly string[] | null | undefined) =>
    list == null ? "Everyone" : `${list.join(" and ")} only`;

  it("names a folder's list, and the … row only when all of it is limited", () => {
    const { index } = library();
    expect(placeAudience(index.byFolderName.get("Minutes")!, audience)).toBe(
      "Everyone",
    );
    expect(
      placeAudience(
        index.byFolderName.get("Chapter files / Committees")!,
        audience,
      ),
    ).toBe("tier:officers only");
  });
});

describe("a page that holds only some of its files (#7680)", () => {
  const partly = resourcesDataFixture({
    folders: [
      folderRow("House", {
        files: 9,
        changed_at: null,
        my_level: "manage",
      }),
    ],
    documents: [
      documentRow("Loose"),
      ...[1, 2, 3].map((n) => documentRow(`Chart ${n}`, { folder: "House" })),
    ],
    viewer: { manages: true, uploads: true },
  });

  it("counts every file, and leads to the ones it doesn't list", () => {
    const top = resourcesTop(partly.index!, null, { meetingsApart: false });
    expect(top.count).toBe(10);
    expect(top.groups).toHaveLength(1);
    expect(top.groups[0]!.files).toHaveLength(3);
    expect(top.groups[0]!.all).toBe(9);
  });

  it("offers none of a folder's files to tick until all are here", () => {
    const house = partly.index!.byFolderName.get("House")!;
    expect(movableFiles(house, partly)).toEqual([]);
    expect(movableFiles({ ...house, whole: true }, partly)).toHaveLength(3);
  });
});
