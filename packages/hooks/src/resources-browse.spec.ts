import { describe, expect, it } from "vitest";
import {
  buildResourceIndex,
  documentChangedAt,
  prepareResourceSearch,
  resourceAudienceLabel,
  resourceAudienceOpen,
  resourceFolderLine,
  resourcePath,
  resourcePlaceOf,
  resourceWhere,
  searchResources,
} from "./resources-browse";
import {
  documentRow,
  driveCopy,
  driveFolder,
  folderRow,
} from "./resources-fixtures";

/** R4Folder's Committees: the fifteen folders the board lists, in its order. */
const COMMITTEES = [
  "Brotherhood",
  "Build To Lead (Brother Development)",
  "Community Service-Philanthropy",
  "Foundations of Courage (NM Education)",
  "Grad Relations",
  "Housing",
  "IFC",
  "Professional Development",
  "Public Relations",
  "Recruitment",
  "Risk",
  "Scholarship",
  "Stewardship",
  "Web-Tech",
  "Wellness",
];

/** A small library shaped like the board's: one Drive under its wrapper. */
function library() {
  const drive = "Northfield Drive";
  const folders = [
    driveFolder(drive),
    driveFolder(`${drive} / Accreditation`),
    driveFolder(`${drive} / Committees`),
    ...COMMITTEES.map((name) => driveFolder(`${drive} / Committees / ${name}`)),
    driveFolder(`${drive} / Committees / Housing / Leases`),
    driveFolder(`${drive} / Committees / Stewardship / Fall 2026`),
    driveFolder(`${drive} / Committees / Stewardship / Fall 2026 / Receipts`),
    // Paths sync shortened: no folder is named "Northfield Drive / …".
    driveFolder(`${drive} / … / Spring 2018`),
    driveFolder(`${drive} / … / Spring 2018 / Exams`),
    driveFolder(`${drive} / … / CS 101`),
    folderRow("Minutes", { minutes_series_key: "root" }),
  ];
  const documents = [
    driveCopy("Read me first", drive, "2026-01-05T10:00:00Z"),
    driveCopy(
      "F26 Stewardship Transactions",
      `${drive} / Committees / Stewardship / Fall 2026`,
      "2026-11-27T15:00:00Z",
      { content_type: "application/vnd.ms-excel" },
    ),
    driveCopy(
      "Lease 2026",
      `${drive} / Committees / Housing / Leases`,
      "2026-08-27T09:00:00Z",
    ),
    driveCopy(
      "Housing budget",
      `${drive} / Committees / Housing`,
      "2026-02-01T09:00:00Z",
    ),
    driveCopy("BUDGET", `${drive} / … / Spring 2018`, "2023-05-02T09:00:00Z"),
    driveCopy(
      "Final exam 10",
      `${drive} / … / Spring 2018 / Exams`,
      "2018-05-02T09:00:00Z",
    ),
    driveCopy(
      "Final exam 2",
      `${drive} / … / Spring 2018 / Exams`,
      "2018-05-01T09:00:00Z",
    ),
    documentRow("Chapter bylaws", { created_at: "2026-10-01T00:00:00Z" }),
    // The member's own upload, in a folder whose list later left them off.
    documentRow("My old notes", { folder: "Exec only" }),
  ];
  return {
    drive,
    folders,
    documents,
    index: buildResourceIndex(folders, documents),
  };
}

describe("buildResourceIndex", () => {
  it("skips the Drive's wrapper: its folders are the first level, in the list's order", () => {
    const { index, folders } = library();
    expect(index.wrapper).toBe(folders[0]);
    expect(index.folders.map((place) => place.label)).toEqual([
      "Accreditation",
      "Committees",
      "…",
      "Minutes",
    ]);
    expect(index.folders.every((place) => place.parent === null)).toBe(true);
  });

  it("lists the wrapper's own files, loose files and a hidden folder's file at the top, by name", () => {
    const { index } = library();
    expect(index.files.map((doc) => doc.title)).toEqual([
      "Chapter bylaws",
      "My old notes",
      "Read me first",
    ]);
  });

  it("counts a folder's own folders and its files at every depth (Committees: 15 folders)", () => {
    const { index } = library();
    const committees = index.folders[1]!;
    expect(committees.folders.map((place) => place.label)).toEqual(COMMITTEES);
    expect(committees.facts).toEqual({
      folders: 15,
      files: 3,
      // Stewardship's sheet, three levels down, is the newest change.
      changedAt: "2026-11-27T15:00:00Z",
      limited: true,
    });
    const housing = committees.folders[5]!;
    expect(housing.facts).toMatchObject({
      folders: 1,
      files: 2,
      changedAt: "2026-08-27T09:00:00Z",
    });
    expect(index.folders[3]!.facts).toEqual({
      folders: 0,
      files: 0,
      changedAt: null,
      limited: false,
    });
  });

  it("draws the folders named past a shortened path inside one … row, which is no folder", () => {
    const { index } = library();
    const gap = index.folders[2]!;
    expect(gap.folder).toBeNull();
    expect(gap.key).toBe("gap:top");
    expect(index.byKey.get("gap:top")).toBe(gap);
    expect(gap.folders.map((place) => place.label)).toEqual([
      "Spring 2018",
      "CS 101",
    ]);
    // A folder inside one of them still sits under it.
    expect(gap.folders[0]!.folders.map((place) => place.label)).toEqual([
      "Exams",
    ]);
    expect(gap.facts).toEqual({
      folders: 2,
      files: 3,
      changedAt: "2023-05-02T09:00:00Z",
      limited: true,
    });
  });

  it("keys each … row by the folder it sits in, and calls it limited only when all of it is", () => {
    const rush = folderRow("Rush");
    const house = folderRow("House");
    const folders = [
      rush,
      folderRow("Rush / … / Flyers", { who_can_see: ["tier:officers"] }),
      folderRow("Rush / … / Bids"),
      house,
      folderRow("House / … / Leases", { who_can_see: ["tier:officers"] }),
    ];
    const index = buildResourceIndex(folders, []);
    const [inRush, inHouse] = [
      index.folders[0]!.folders[0]!,
      index.folders[1]!.folders[0]!,
    ];
    expect([inRush.key, inHouse.key]).toEqual([
      `gap:${rush.id}`,
      `gap:${house.id}`,
    ]);
    expect(index.byKey.get(inRush.key)).toBe(inRush);
    expect(index.byKey.get(inHouse.key)).toBe(inHouse);
    // One open folder inside makes the row open; all limited makes it limited.
    expect(inRush.facts.limited).toBe(false);
    expect(inHouse.facts.limited).toBe(true);
  });

  it("sorts a folder's files by name, numbers by value", () => {
    const { index } = library();
    const exams = index.folders[2]!.folders[0]!.folders[0]!;
    expect(exams.files.map((doc) => doc.title)).toEqual([
      "Final exam 2",
      "Final exam 10",
    ]);
  });

  it("keeps a synced folder at the top whose parent the member can't see", () => {
    const folders = [
      driveFolder("Northfield Drive / Rush"),
      driveFolder("Northfield Drive / Rush / 2024"),
    ];
    const index = buildResourceIndex(folders, []);
    expect(index.wrapper).toBeNull();
    expect(index.folders.map((place) => place.label)).toEqual([
      "Northfield Drive / Rush",
    ]);
  });

  it("groups shortened folders under a Drive folder whose name sync cut to 40 characters", () => {
    const drive = "Alpha Beta Gamma Chapter Shared Drive Files";
    const head = drive.slice(0, 40).trim();
    const flyers = driveFolder(`${head} / … / 2025 / Flyers`);
    const folders = [
      driveFolder(drive),
      driveFolder(`${drive} / Rush`),
      driveFolder(`${head} / … / 2025`),
      flyers,
    ];
    const doc = driveCopy("Flyer", flyers.name, "2026-01-01T00:00:00Z");
    const index = buildResourceIndex(folders, [doc]);

    expect(index.wrapper).toBe(folders[0]);
    expect(index.folders.map((place) => place.label)).toEqual(["Rush", "…"]);
    const gap = index.folders[1]!;
    expect(gap.folders.map((place) => place.label)).toEqual(["2025"]);
    // The place holds the folder as the API named it, so its files find it.
    const place = gap.folders[0]!.folders[0]!;
    expect(place.folder).toBe(flyers);
    expect(place.files).toEqual([doc]);
    expect(resourceWhere(index, doc)).toBe("… / 2025 / Flyers");
  });

  it("keeps shortened Drive folders out of an officer's folder of the same name", () => {
    // The officer's folder had the name first, so sync numbered its own.
    const own = folderRow("Chapter files");
    const folders = [
      own,
      driveFolder("Chapter files (2)"),
      driveFolder("Chapter files (2) / Rush"),
      driveFolder("Chapter files / … / 2025 / Flyers"),
    ];
    const index = buildResourceIndex(folders, []);

    expect(index.folders.map((place) => place.label)).toEqual([
      "Chapter files",
      "Rush",
      "…",
    ]);
    expect(index.folders[0]!.folder).toBe(own);
    expect(index.folders[0]!.folders).toEqual([]);
    expect(index.folders[2]!.folders.map((place) => place.label)).toEqual([
      "2025 / Flyers",
    ]);
  });

  it("keeps a Drive folder with no folders in it as a row", () => {
    const folders = [driveFolder("Photos")];
    const index = buildResourceIndex(folders, [
      driveCopy("Composite", "Photos", "2026-02-05T00:00:00Z"),
    ]);
    expect(index.wrapper).toBeNull();
    expect(index.folders[0]!.files).toHaveLength(1);
    expect(index.files).toEqual([]);
  });
});

describe("resourcePath and resourceWhere", () => {
  it("gives the path across the top without the wrapper, the place last", () => {
    const { index, drive } = library();
    const receipts = index.byFolderName.get(
      `${drive} / Committees / Stewardship / Fall 2026 / Receipts`,
    )!;
    expect(resourcePath(receipts).map((step) => step.label)).toEqual([
      "Committees",
      "Stewardship",
      "Fall 2026",
      "Receipts",
    ]);
    expect(resourcePath(receipts)[0]!.key).toBe(index.folders[1]!.key);
    expect(resourcePath(null)).toEqual([]);
  });

  it("says where a file lives, and nothing for a file at the top", () => {
    const { index, drive, documents } = library();
    expect(
      resourceWhere(index, {
        folder: `${drive} / Committees / Stewardship / Fall 2026`,
      }),
    ).toBe("Committees / Stewardship / Fall 2026");
    expect(resourceWhere(index, { folder: `${drive} / … / Spring 2018` })).toBe(
      "… / Spring 2018",
    );
    // In the wrapper itself, in no folder, and in a folder they can't see.
    expect(resourceWhere(index, documents[0]!)).toBeNull();
    expect(resourceWhere(index, { folder: null })).toBeNull();
    expect(resourcePlaceOf(index, { folder: "Exec only" })).toBeNull();
  });
});

describe("resourceFolderLine", () => {
  it("reads as the boards' rows do", () => {
    expect(
      resourceFolderLine({ folders: 15, files: 2169 }, "Officers only"),
    ).toBe("15 folders · 2,169 files · Officers only");
    expect(resourceFolderLine({ folders: 1, files: 8 })).toBe(
      "1 folder · 8 files",
    );
    expect(resourceFolderLine({ folders: 0, files: 1 })).toBe("1 file");
    expect(resourceFolderLine({ folders: 0, files: 0 }, "Everyone")).toBe(
      "Empty · Everyone",
    );
  });
});

describe("resourceAudienceLabel", () => {
  const options = [
    { entry: "tier:officers", kind: "tier", name: "Officers" },
    { entry: "tier:exec", kind: "tier", name: "Exec" },
    { entry: "tier:members", kind: "tier", name: "Members" },
    { entry: "role:treasurer", kind: "role", name: "Treasurer" },
    { entry: "role:actives", kind: "role", name: "Actives" },
    { entry: "group:fall", kind: "group", name: "Fall 2026" },
  ];

  it("says Everyone in the chapter for a folder with no list", () => {
    expect(resourceAudienceLabel(null, options)).toBe(
      "Everyone in the chapter",
    );
    expect(resourceAudienceLabel(undefined)).toBe("Everyone in the chapter");
    expect(resourceAudienceOpen(null)).toBe(true);
    expect(resourceAudienceOpen(["role:actives"])).toBe(false);
  });

  it("reads the closed default as Actives, whoever made it and whoever looks", () => {
    // Options list tiers top first: officers, exec, members.
    expect(
      resourceAudienceLabel(["role:actives", "tier:officers"], options),
    ).toBe("Actives");
    expect(
      resourceAudienceLabel(
        ["role:actives", "tier:officers", "tier:exec"],
        options,
      ),
    ).toBe("Actives");
    // A tier below a gap isn't the top run: it is named.
    expect(resourceAudienceLabel(["role:actives", "tier:exec"], options)).toBe(
      "Actives and Exec",
    );
    // A list of the top tiers alone still names them.
    expect(resourceAudienceLabel(["tier:officers"], options)).toBe("Officers");
  });

  it("names a list of one or two tiers or roles", () => {
    expect(resourceAudienceLabel(["tier:officers"], options)).toBe("Officers");
    expect(resourceAudienceLabel(["tier:exec", "tier:members"], options)).toBe(
      "Exec and Members",
    );
    expect(
      resourceAudienceLabel(["role:treasurer", "role:actives"], options),
    ).toBe("Treasurer and Actives");
  });

  it("says Limited rather than name people a list may not mean", () => {
    expect(
      resourceAudienceLabel(
        ["tier:exec", "tier:members", "role:treasurer"],
        options,
      ),
    ).toBe("Limited");
    expect(resourceAudienceLabel(["group:fall"], options)).toBe("Limited");
    expect(resourceAudienceLabel(["role:gone"], options)).toBe("Limited");
    // The chapter's tiers aren't known (a member can't read the options).
    expect(resourceAudienceLabel(["tier:officers"])).toBe("Limited");
    expect(resourceAudienceLabel([], options)).toBe("Limited");
  });
});

describe("documentChangedAt", () => {
  it("is the Drive file's own time for a copy, else when it was added", () => {
    expect(
      documentChangedAt({
        created_at: "2026-11-27T12:00:00Z",
        drive_modified_at: "2018-05-02T09:00:00Z",
      }),
    ).toBe("2018-05-02T09:00:00Z");
    expect(
      documentChangedAt({
        created_at: "2026-10-01T00:00:00Z",
        drive_modified_at: null,
      }),
    ).toBe("2026-10-01T00:00:00Z");
  });
});

describe("searchResources", () => {
  it("finds by title, newest change first, each saying where it lives", () => {
    const { index } = library();
    const rows = searchResources(
      index,
      prepareResourceSearch(index.documents),
      "budget",
    );
    expect(
      rows.map((row) => [row.doc.title, row.where, row.changedAt]),
    ).toEqual([
      ["Housing budget", "Committees / Housing", "2026-02-01T09:00:00Z"],
      ["BUDGET", "… / Spring 2018", "2023-05-02T09:00:00Z"],
    ]);
    expect(rows[0]!.kind).toBe("pdf");
  });

  it("orders by when the file changed, not when sync copied it", () => {
    const { index } = library();
    const rows = searchResources(
      index,
      prepareResourceSearch(index.documents),
      "final exam",
    );
    expect(rows.map((row) => row.doc.title)).toEqual([
      "Final exam 10",
      "Final exam 2",
    ]);
  });

  it("narrows to one place and everything inside it", () => {
    const { index } = library();
    const prepared = prepareResourceSearch(index.documents);
    const committees = index.folders[1]!;
    expect(
      searchResources(index, prepared, "budget", committees).map(
        (row) => row.doc.title,
      ),
    ).toEqual(["Housing budget"]);
    // The … row holds what is named past it.
    expect(
      searchResources(index, prepared, "exam", index.folders[2]!).map(
        (row) => row.doc.title,
      ),
    ).toEqual(["Final exam 10", "Final exam 2"]);
  });

  it("forgives a typo and matches a folder's name, as Documents does", () => {
    const { index } = library();
    const prepared = prepareResourceSearch(index.documents);
    expect(
      searchResources(index, prepared, "stewardshp").map(
        (row) => row.doc.title,
      ),
    ).toEqual(["F26 Stewardship Transactions"]);
  });

  it("finds nothing until something is typed", () => {
    const { index } = library();
    expect(
      searchResources(index, prepareResourceSearch(index.documents), "  "),
    ).toEqual([]);
  });

  it("matches an uploader by name when the roster is passed", () => {
    const { index } = library();
    const prepared = prepareResourceSearch(index.documents, (id) =>
      id === "user-uploader" ? "Ryan Castellano" : null,
    );
    expect(
      searchResources(index, prepared, "castellano").map(
        (row) => row.doc.title,
      ),
    ).toEqual(["My old notes", "Chapter bylaws"]);
  });
});

describe("a library that holds only some of its files", () => {
  const partly = () =>
    buildResourceIndex(
      [
        folderRow("House", { files: 5, changed_at: "2026-11-20T10:00:00Z" }),
        folderRow("House / Keys", {
          files: 1,
          changed_at: "2026-11-02T10:00:00Z",
        }),
        folderRow("Rush", { files: 0, changed_at: null }),
      ],
      [
        documentRow("Loose"),
        documentRow("Chore chart", { folder: "House" }),
        documentRow("Front door", { folder: "House / Keys" }),
      ],
    );

  it("says what each folder holds from its count, the folders inside included", () => {
    const { byFolderName, count } = partly();
    expect(byFolderName.get("House")!.facts).toMatchObject({
      files: 6,
      changedAt: "2026-11-20T10:00:00Z",
    });
    expect(byFolderName.get("Rush")!.facts.files).toBe(0);
    expect(count).toBe(7);
  });

  it("knows which folders it holds every file of", () => {
    const { byFolderName } = partly();
    expect(byFolderName.get("House")!.whole).toBe(false);
    expect(byFolderName.get("House / Keys")!.whole).toBe(true);
    expect(byFolderName.get("Rush")!.whole).toBe(true);
  });

  it("counts the files themselves where a folder has no count", () => {
    const index = buildResourceIndex(
      [folderRow("House")],
      [documentRow("Chore chart", { folder: "House" })],
    );
    expect(index.byFolderName.get("House")).toMatchObject({
      whole: true,
      facts: { files: 1 },
    });
  });
});
