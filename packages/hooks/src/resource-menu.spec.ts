import { describe, expect, it } from "vitest";
import {
  fileLevel,
  fileMenu,
  folderMenu,
  type ResourceViewer,
} from "./resource-menu";
import {
  documentRow,
  driveCopy,
  driveFolder,
  folderRow,
} from "./resources-fixtures";

const MEMBER: ResourceViewer = {
  userId: "user-member",
  manages: false,
  uploads: false,
};
const UPLOADER: ResourceViewer = {
  userId: "user-uploader",
  manages: false,
  uploads: true,
};
const OFFICER: ResourceViewer = {
  userId: "user-officer",
  manages: true,
  uploads: true,
};

const labels = (rows: { label: string }[]) => rows.map((row) => row.label);

/** Somewhere else the member may put a file, so a move has a destination. */
const ELSEWHERE = folderRow("Flyers", { my_level: "edit", my_can_add: true });

describe("fileMenu, as R4Menus draws each one", () => {
  it("a file from Google Drive, for an officer who manages its folder", () => {
    const folder = driveFolder("Drive / Chapter-Wide", {
      my_level: "manage",
      my_can_add: true,
    });
    const doc = driveCopy(
      "Northfield Blacklist",
      folder.name,
      "2026-10-25T00:00:00Z",
    );
    expect(
      labels(fileMenu(doc, { folder, folders: [folder], viewer: MEMBER })),
    ).toEqual([
      "Open",
      "Open in Google Drive",
      "Download",
      "Copy link",
      "Send in chat",
      "Details",
      "Rename in Google Drive",
      "Pin for the chapter",
      "Who can see",
    ]);
  });

  it("a file uploaded to Frapp, for whoever can manage its folder", () => {
    const folder = folderRow("Rush", { my_level: "manage", my_can_add: true });
    const doc = documentRow("Flyer", { folder: "Rush" });
    const rows = fileMenu(doc, {
      folder,
      folders: [folder, ELSEWHERE],
      viewer: MEMBER,
    });
    expect(labels(rows)).toEqual([
      "Open",
      "Download",
      "Copy link",
      "Send in chat",
      "Details",
      "Upload a new version",
      "Rename",
      "Move",
      "Pin for the chapter",
      "Who can see",
      "Delete",
    ]);
    expect(
      rows.filter((row) => row.destructive).map((row) => row.action),
    ).toEqual(["delete"]);
  });

  it("any file, for a member: only what they may do", () => {
    const folder = driveFolder("Drive / Chapter-Wide");
    const drive = driveCopy(
      "How to Order Letters",
      folder.name,
      "2026-08-01T00:00:00Z",
    );
    expect(
      labels(fileMenu(drive, { folder, folders: [folder], viewer: MEMBER })),
    ).toEqual([
      "Open",
      "Open in Google Drive",
      "Download",
      "Copy link",
      "Send in chat",
      "Details",
      "Rename in Google Drive",
    ]);
    const upload = documentRow("Flyer", { folder: "Rush" });
    const rush = folderRow("Rush");
    expect(
      labels(
        fileMenu(upload, { folder: rush, folders: [rush], viewer: MEMBER }),
      ),
    ).toEqual(["Open", "Download", "Copy link", "Send in chat", "Details"]);
  });

  it("in a chat only chapter, reads and copies, and an officer still deletes (#8877)", () => {
    const folder = folderRow("Rush", { my_level: "manage", my_can_add: true });
    const doc = documentRow("Flyer", { folder: "Rush" });
    const readOnly = {
      ...MEMBER,
      manages: true,
      uploads: true,
      readOnly: true,
    };
    const reads = ["Open", "Download", "Copy link", "Send in chat", "Details"];
    const menuOf = (viewer: ResourceViewer, level = folder) =>
      labels(
        fileMenu(doc, {
          folder: level,
          folders: [folder, ELSEWHERE],
          viewer,
          starred: false,
        }),
      );
    expect(menuOf(readOnly)).toEqual(reads);
    expect(menuOf({ ...MEMBER, readOnly: true }, folderRow("Rush"))).toEqual(
      reads,
    );
    expect(
      labels(folderMenu(folder, { starred: false, readOnly: true })),
    ).toEqual(["Open", "Copy link"]);
  });

  it("offers a kept name only what reads it, until the live answer says more", () => {
    const viewer = { ...MEMBER, manages: true, uploads: true, still: true };
    const folder = folderRow("Rush", { my_level: "view" });
    const on = (doc: ReturnType<typeof documentRow>) =>
      labels(fileMenu(doc, { folder, folders: null, viewer, starred: false }));
    expect(on(documentRow("Flyer", { folder: "Rush" }))).toEqual([
      "Open",
      "Download",
      "Copy link",
    ]);
    expect(labels(folderMenu(folder, { starred: false, still: true }))).toEqual(
      ["Open", "Copy link"],
    );
  });
});

describe("fileMenu, by level (R4Levels)", () => {
  const upload = documentRow("Flyer", { folder: "Rush" });

  it("Can edit renames, moves, deletes and uploads a new version of anyone's file, but doesn't pin or set who sees it", () => {
    const folder = folderRow("Rush", { my_level: "edit", my_can_add: true });
    const other = folderRow("Flyers", { my_level: "edit", my_can_add: true });
    expect(
      labels(
        fileMenu(upload, { folder, folders: [folder, other], viewer: MEMBER }),
      ),
    ).toEqual([
      "Open",
      "Download",
      "Copy link",
      "Send in chat",
      "Details",
      "Upload a new version",
      "Rename",
      "Move",
      "Delete",
    ]);
  });

  it("its uploader keeps rename, move, a new version and who sees it, and never Delete", () => {
    const folder = folderRow("Rush");
    expect(
      labels(fileMenu(upload, { folder, folders: [folder], viewer: UPLOADER })),
    ).toEqual([
      "Open",
      "Download",
      "Copy link",
      "Send in chat",
      "Details",
      "Upload a new version",
      "Rename",
      "Move",
      "Who can see",
    ]);
  });

  it("offers no Move to someone whose level is in this folder alone: the file has nowhere they may put it", () => {
    const folder = folderRow("Rush", { my_level: "edit", my_can_add: true });
    const closed = folderRow("Exec");
    const rows = (viewer: ResourceViewer) =>
      labels(fileMenu(upload, { folder, folders: [folder, closed], viewer }));
    expect(rows(MEMBER)).not.toContain("Move");
    expect(rows(MEMBER)).toContain("Rename");
    // Upload documents adds a file at the top level, so there is somewhere.
    expect(rows({ ...MEMBER, uploads: true })).toContain("Move");
    // Its uploader needs only to see where it goes.
    expect(rows(UPLOADER)).toContain("Move");
  });

  it("offers no Move until the member's folders load, or out of a folder they can't see", () => {
    const folder = folderRow("Rush", { my_level: "edit" });
    expect(
      labels(fileMenu(upload, { folder, folders: null, viewer: MEMBER })),
    ).not.toContain("Move");
    expect(
      labels(fileMenu(upload, { folder: null, folders: [], viewer: UPLOADER })),
    ).not.toContain("Move");
  });

  it("a file at the top level is managed by the chapter's Documents permission alone", () => {
    const top = documentRow("Chapter bylaws", { uploaded_by: "user-other" });
    expect(
      labels(fileMenu(top, { folder: null, folders: [], viewer: MEMBER })),
    ).toEqual(["Open", "Download", "Copy link", "Send in chat", "Details"]);
    expect(
      labels(fileMenu(top, { folder: null, folders: [], viewer: OFFICER })),
    ).toEqual([
      "Open",
      "Download",
      "Copy link",
      "Send in chat",
      "Details",
      "Upload a new version",
      "Rename",
      "Move",
      "Pin for the chapter",
      "Who can see",
      "Delete",
    ]);
    expect(fileLevel(null, MEMBER)).toBe("view");
    expect(fileLevel(null, OFFICER)).toBe("manage");
    expect(fileLevel({ my_level: "edit" }, MEMBER)).toBe("edit");
  });

  it("a documents manager gets what the API gives them in a folder shown only to find a file: Can view", () => {
    const folder = folderRow("Exec", { my_level: "view" });
    const packet = documentRow("Packet", { uploaded_by: "user-other" });
    expect(
      labels(fileMenu(packet, { folder, folders: [folder], viewer: OFFICER })),
    ).toEqual(["Open", "Download", "Copy link", "Send in chat", "Details"]);
  });

  it("an uploader who lost Upload documents isn't asked who can see it, with no choices to read", () => {
    const folder = folderRow("Rush");
    const rows = labels(
      fileMenu(upload, {
        folder,
        folders: [folder],
        viewer: { ...UPLOADER, uploads: false },
      }),
    );
    expect(rows).toContain("Rename");
    expect(rows).not.toContain("Who can see");
  });

  it("a pinned file offers Unpin in Pin's place", () => {
    const folder = folderRow("Rush", { my_level: "manage" });
    const pinned = documentRow("House rules", {
      folder: "Rush",
      pinned_at: "2026-11-01T00:00:00Z",
    });
    const rows = labels(
      fileMenu(pinned, { folder, folders: [folder], viewer: MEMBER }),
    );
    expect(rows).toContain("Unpin for the chapter");
    expect(rows).not.toContain("Pin for the chapter");
  });

  it("a file added by its Drive link is moved and deleted here, and renamed in Drive", () => {
    const folder = folderRow("Rush", { my_level: "manage" });
    const linked = documentRow("Budget sheet", {
      folder: "Rush",
      drive_file_id: "drive-1",
      drive_link_status: "active",
      drive_url: "https://docs.google.com/spreadsheets/d/1/edit",
    });
    expect(
      labels(
        fileMenu(linked, {
          folder,
          folders: [folder, ELSEWHERE],
          viewer: MEMBER,
        }),
      ),
    ).toEqual([
      "Open",
      "Open in Google Drive",
      "Download",
      "Copy link",
      "Send in chat",
      "Details",
      "Rename in Google Drive",
      "Move",
      "Pin for the chapter",
      "Who can see",
      "Delete",
    ]);
  });

  it("a file added by its Drive link belongs to whoever added it, who says who sees it", () => {
    const folder = folderRow("Rush");
    const linked = documentRow("Budget sheet", {
      folder: "Rush",
      uploaded_by: UPLOADER.userId,
      drive_file_id: "drive-1",
      drive_link_status: "active",
    });
    const rows = (doc: typeof linked) =>
      labels(fileMenu(doc, { folder, folders: [folder], viewer: UPLOADER }));
    expect(rows(linked)).toContain("Who can see");
    // A copy from the connected folder is filed under whoever connected it.
    expect(rows({ ...linked, drive_link_status: null })).not.toContain(
      "Who can see",
    );
  });

  it("a file added to an event offers no Who can see: the event's invite says who", () => {
    const folder = folderRow("Event files", { my_level: "manage" });
    const filed = { ...upload, event_id: "event-1" };
    for (const viewer of [UPLOADER, OFFICER]) {
      const rows = labels(
        fileMenu(filed, { folder, folders: [folder], viewer }),
      );
      expect(rows).not.toContain("Who can see");
      expect(rows).toContain("Rename");
    }
  });

  it("minutes open as minutes: no file to download, rename, share or delete", () => {
    const folder = folderRow("Minutes", {
      my_level: "manage",
      minutes_series_key: "root",
    });
    const minutes = documentRow("Chapter", {
      folder: "Minutes",
      storage_path: null,
      uploaded_by: null,
      content_type: null,
      meeting_id: "meeting-1",
    });
    expect(
      labels(fileMenu(minutes, { folder, folders: [folder], viewer: OFFICER })),
    ).toEqual(["Open", "Copy link", "Move", "Pin for the chapter"]);
    expect(
      labels(
        fileMenu(minutes, {
          folder,
          folders: [folder, ELSEWHERE],
          viewer: MEMBER,
        }),
      ),
    ).toEqual(["Open", "Copy link", "Move", "Pin for the chapter"]);
  });
});

describe("folderMenu, as R4Menus draws each one", () => {
  it("a folder from Google Drive, for whoever can manage it", () => {
    const folder = driveFolder("Drive / Committees", {
      my_level: "manage",
      my_can_add: true,
    });
    expect(labels(folderMenu(folder))).toEqual([
      "Open",
      "Open in Google Drive",
      "Copy link",
      "Upload here",
      "Pin for the chapter",
      "Who can see and edit",
    ]);
  });

  it("a folder made in Frapp, for whoever can manage it (Move waits on a route)", () => {
    const folder = folderRow("Rush", { my_level: "manage", my_can_add: true });
    const rows = folderMenu(folder);
    expect(labels(rows)).toEqual([
      "Open",
      "Copy link",
      "New folder",
      "Upload here",
      "Rename",
      "Pin for the chapter",
      "Who can see and edit",
      "Delete",
    ]);
    expect(rows.at(-1)).toEqual({
      action: "delete",
      label: "Delete",
      destructive: true,
    });
  });

  it("Can edit adds a file or a folder, and leaves rename, pin, the lists and delete to a manager", () => {
    const folder = folderRow("Rush", { my_level: "edit", my_can_add: true });
    expect(labels(folderMenu(folder))).toEqual([
      "Open",
      "Copy link",
      "New folder",
      "Upload here",
    ]);
  });

  it("a member with Upload documents adds a file wherever they see", () => {
    expect(labels(folderMenu(folderRow("Rush", { my_can_add: true })))).toEqual(
      ["Open", "Copy link", "New folder", "Upload here"],
    );
    expect(
      labels(folderMenu(driveFolder("Drive / Rush", { my_can_add: true }))),
    ).toEqual(["Open", "Open in Google Drive", "Copy link", "Upload here"]);
  });

  it("a member opens it and copies its link", () => {
    expect(labels(folderMenu(folderRow("Rush")))).toEqual([
      "Open",
      "Copy link",
    ]);
  });

  it("a pinned folder offers Unpin, and the … row only opens", () => {
    const pinned = folderRow("Rush", {
      my_level: "manage",
      pinned_at: "2026-11-01T00:00:00Z",
    });
    expect(labels(folderMenu(pinned))).toContain("Unpin for the chapter");
    expect(labels(folderMenu(null))).toEqual(["Open"]);
  });
});

describe("Star and Rename in Google Drive (#7900, as today's Documents has them)", () => {
  const folder = folderRow("Rush", { my_level: "view" });
  const doc = documentRow("Flyer", { folder: "Rush" });

  it("offers Star to anyone who sees a file or a folder, Unstar once starred, in the marks' group", () => {
    for (const viewer of [MEMBER, UPLOADER, OFFICER]) {
      const rows = fileMenu(doc, {
        folder,
        folders: [folder],
        viewer,
        starred: false,
      });
      expect(labels(rows)).toContain("Star");
      expect(rows.find((row) => row.action === "star")).toEqual({
        action: "star",
        label: "Star",
      });
    }
    expect(
      labels(
        fileMenu(doc, {
          folder,
          folders: [folder],
          viewer: MEMBER,
          starred: true,
        }),
      ),
    ).toEqual([
      "Open",
      "Download",
      "Copy link",
      "Send in chat",
      "Details",
      "Unstar",
    ]);
    expect(labels(folderMenu(folder, { starred: false }))).toEqual([
      "Open",
      "Copy link",
      "Star",
    ]);
    const managed = folderRow("Rush", { my_level: "manage", my_can_add: true });
    const rows = labels(folderMenu(managed, { starred: true }));
    // Before the pin, after Rename; Delete stays last.
    expect(rows.slice(rows.indexOf("Rename"))).toEqual([
      "Rename",
      "Unstar",
      "Pin for the chapter",
      "Who can see and edit",
      "Delete",
    ]);
  });

  it("leaves Star off while the member's stars load, and off the … row", () => {
    expect(
      labels(fileMenu(doc, { folder, folders: [folder], viewer: MEMBER })),
    ).not.toContain("Star");
    expect(labels(folderMenu(folder))).not.toContain("Star");
    expect(labels(folderMenu(null, { starred: false }))).toEqual(["Open"]);
  });

  it("stars minutes too, which are no file", () => {
    const minutes = documentRow("Chapter", {
      folder: "Rush",
      storage_path: null,
      meeting_id: "meeting-1",
    });
    expect(
      labels(
        fileMenu(minutes, {
          folder,
          folders: [folder],
          viewer: MEMBER,
          starred: false,
        }),
      ),
    ).toEqual(["Open", "Copy link", "Star"]);
  });

  it("offers Rename in Google Drive in Rename's place, at every level, on a file from Drive", () => {
    const driveFolderRow = driveFolder("Drive / Rush");
    const drive = driveCopy(
      "Bylaws",
      driveFolderRow.name,
      "2026-08-01T00:00:00Z",
    );
    for (const level of ["view", "edit", "manage"] as const) {
      const at = { ...driveFolderRow, my_level: level };
      const rows = labels(
        fileMenu(drive, { folder: at, folders: [at], viewer: MEMBER }),
      );
      expect(rows).toContain("Rename in Google Drive");
      expect(rows).not.toContain("Rename");
    }
    // A file uploaded to Frapp, with no Drive link, never offers it.
    expect(
      labels(fileMenu(doc, { folder, folders: [folder], viewer: OFFICER })),
    ).not.toContain("Rename in Google Drive");
  });
});
