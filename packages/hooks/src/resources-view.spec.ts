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
} from "./resources-fixtures";
import {
  CHANGED_LATELY_SHOWN,
  RESOURCES_WORDS,
  changedRowWhen,
  isResourcesDayOne,
  menuFolderOf,
  offersDayOne,
  placeAudience,
  placeFromParam,
  renamedFolderName,
  resourceDetails,
  resourceFileMeta,
  resourceFileRowMeta,
  resourcesDayOne,
  resourcesTop,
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
    driveCopy("House rules", "Chapter files / Chapter-Wide", "2025-04-01T00:00:00Z", {
      pinned_at: "2026-11-03T00:00:00Z",
    }),
    driveCopy("Chapter bylaws", "Chapter files / Chapter-Wide", "2025-04-01T00:00:00Z", {
      pinned_at: "2026-11-01T00:00:00Z",
    }),
    recordingMinutesRow(),
  ];
  return { folders, documents, index: buildResourceIndex(folders, documents) };
}

describe("resourcesTop (R4Docs)", () => {
  it("leads with what is pinned, folders first, each oldest pin first", () => {
    const { index } = library();
    const top = resourcesTop(index, NOW);
    expect(
      top.pinned.map((row) =>
        row.type === "folder" ? row.place.label : row.doc.title,
      ),
    ).toEqual(["Chapter-Wide", "Chapter bylaws", "House rules"]);
    const bylaws = top.pinned[1];
    expect(bylaws?.type === "file" && bylaws.where).toBe("Chapter-Wide");
  });

  it("lists your own stars under Pinned, folders first, never twice", () => {
    const { index } = library();
    const stewardship = [...index.byKey.values()].find(
      (place) => place.label === "Stewardship",
    );
    const sheet = index.documents.find(
      (doc) => doc.title === "F26 Stewardship Transactions",
    );
    const bylaws = index.documents.find(
      (doc) => doc.title === "Chapter bylaws",
    );
    const top = resourcesTop(index, NOW, {
      folder_ids: [stewardship!.folder!.id],
      // The bylaws are pinned already, so they stay under Pinned alone.
      document_ids: [sheet!.id, bylaws!.id],
    });
    expect(
      top.starred.map((row) =>
        row.type === "folder" ? row.place.label : row.doc.title,
      ),
    ).toEqual(["Stewardship", "F26 Stewardship Transactions"]);
    expect(resourcesTop(index, NOW).starred).toEqual([]);
  });

  it("opens on what changed lately, newest first", () => {
    const { index } = library();
    const top = resourcesTop(index, NOW);
    expect(
      top.changed.map((row) => (row.type === "file" ? row.doc.title : "burst")),
    ).toEqual(["F26 Stewardship Transactions", "Recording Committee Meeting"]);
    expect(changedRowWhen(top.changed[0]!, NOW)).toBe("Yesterday");
    expect(CHANGED_LATELY_SHOWN).toBe(3);
  });

  it("lists the Drive's own folders at the first level, its wrapper skipped", () => {
    const { index } = library();
    expect(resourcesTop(index, NOW).folders.map((place) => place.label)).toEqual(
      ["Committees", "Chapter-Wide", "Minutes"],
    );
  });

  it("says a burst changed this month", () => {
    const { index } = library();
    const receipts = Array.from({ length: 3 }, (_, at) =>
      driveCopy(
        `receipt-${at}`,
        "Chapter files / Committees / Stewardship",
        new Date(2026, 11, 1 + at, 12).toISOString(),
        { content_type: "image/jpeg" },
      ),
    );
    const withBurst = buildResourceIndex(
      library().folders,
      [...index.documents, ...receipts],
    );
    const burst = resourcesTop(withBurst, NOW).changed.find(
      (row) => row.type === "burst",
    );
    expect(burst && changedRowWhen(burst, NOW)).toBe(RESOURCES_WORDS.thisMonth);
  });
});

describe("a member's view", () => {
  it("shows only what the member's lists give them: Minutes and its rows", () => {
    // The Drive is shared with officers only, so a member's lists hold
    // Minutes alone (R4Phones, "A member today").
    const { folders, documents } = library();
    const index = buildResourceIndex(
      folders.filter((folder) => folder.name === "Minutes"),
      documents.filter((doc) => doc.folder === "Minutes"),
    );
    const top = resourcesTop(index, NOW);
    expect(top.pinned).toEqual([]);
    expect(top.folders.map((place) => place.label)).toEqual(["Minutes"]);
    expect(
      top.changed.map((row) => (row.type === "file" ? row.doc.title : "")),
    ).toEqual(["Recording Committee Meeting"]);
    expect(isResourcesDayOne(index)).toBe(false);
  });
});

describe("placeFromParam", () => {
  it("reads a place's key, a folder's full name, and the gap row", () => {
    const { index } = library();
    const committees = index.byFolderName.get("Chapter files / Committees")!;
    expect(placeFromParam(index, committees.key)).toBe(committees);
    // A link from before the new look names the folder in full.
    expect(placeFromParam(index, "Chapter files / Committees")).toBe(committees);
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

  it("offers an officer each way in they may use, and a member nothing", () => {
    const manager = resourcesDayOne({ userId: "u", manages: true, uploads: false });
    expect(manager).toEqual({ drive: true, upload: true, folder: true });
    const uploader = resourcesDayOne({ userId: "u", manages: false, uploads: true });
    expect(uploader).toEqual({ drive: false, upload: true, folder: false });
    const member = resourcesDayOne({ userId: "u", manages: false, uploads: false });
    expect(offersDayOne(member)).toBe(false);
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

describe("rows' words", () => {
  it("leads a file's line with its kind, then where it lives", () => {
    expect(resourceFileMeta("spreadsheet", "Committees / Stewardship")).toBe(
      "Sheet · Committees / Stewardship",
    );
    expect(resourceFileMeta("minutes", null)).toBe("Minutes");
    expect(resourceFileRowMeta("image", new Date(2026, 10, 16, 12).toISOString(), NOW)).toBe(
      "Image · November 16",
    );
  });

  it("lists a file's details, its own list narrowing its folder's", () => {
    const { index, documents } = library();
    const sheet = documents[0]!;
    const lines = resourceDetails(sheet, index, {
      now: NOW,
      audience: (list) => (list == null ? "Everyone" : `${list.length} entries`),
    });
    expect(lines).toEqual([
      { label: "Kind", value: "Sheet" },
      { label: "Folder", value: "Committees / Stewardship" },
      { label: "Changed", value: "Yesterday" },
      { label: "Added", value: "November 27" },
      { label: "From", value: "Google Drive" },
      { label: "Who can see", value: "1 entries" },
    ]);
    expect(menuFolderOf(index, sheet)?.name).toBe(
      "Chapter files / Committees / Stewardship",
    );
  });
});

describe("fileMenu on the phone (R4Phones2)", () => {
  it("drops Open, since a tap opens, and says Save or share for Download", () => {
    const { index, documents } = library();
    const sheet = documents[0]!;
    const viewer = { userId: "u", manages: true, uploads: true };
    const args = { folder: menuFolderOf(index, sheet), folders: null, viewer };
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
      "Who can see",
    ]);
  });
});

describe("Find's Documents group (3C4)", () => {
  it("lists matching files with their kind, where and when, opening the folder", () => {
    const { index } = library();
    const rows = searchResources(index, prepareResourceSearch(index), "stewardship");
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
    const rows = searchResources(index, prepareResourceSearch(index), "bylaws");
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
      placeAudience(index.byFolderName.get("Chapter files / Committees")!, audience),
    ).toBe("tier:officers only");
  });

  it("says Limited in Details when two lists apply, or the folder is out of sight", () => {
    const folders = [
      folderRow("Exec", { who_can_see: ["tier:exec"] }),
      folderRow("Open"),
    ];
    const both = documentRow("Both lists", {
      folder: "Exec",
      who_can_see: ["tier:officers", "tier:exec"],
    });
    const own = documentRow("Own list", { folder: "Open", who_can_see: ["tier:exec"] });
    const hidden = documentRow("Hidden folder", { folder: "Board" });
    const index = buildResourceIndex(folders, [both, own, hidden]);
    const who = (doc: typeof both) =>
      resourceDetails(doc, index, { now: NOW, audience }).find(
        (line) => line.label === "Who can see",
      )?.value;
    expect(who(both)).toBe("Limited");
    expect(who(own)).toBe("tier:exec only");
    expect(who(hidden)).toBe("Limited");
  });
});
