import { describe, expect, it } from "vitest";
import {
  documentActionBlock,
  isDriveFolderCopy,
  isOwnUpload,
  levelAtLeast,
  mayDoToDocument,
  type DocumentAction,
  type DocumentOrigin,
  type FolderLevel,
} from "./document-actions";

const upload: DocumentOrigin = {
  uploaded_by: "me",
  drive_file_id: null,
  drive_link_status: null,
  meeting_id: null,
  event_id: null,
};
const folderCopy = { ...upload, drive_file_id: "drive-1" };
const linked = { ...folderCopy, drive_link_status: "active" };
const minutes = { ...upload, uploaded_by: null, meeting_id: "meeting-1" };
const eventFile = { ...upload, event_id: "event-1" };

const ACTIONS: DocumentAction[] = [
  "rename",
  "move",
  "new-version",
  "access",
  "readers",
  "pin",
  "delete",
];

/** What `who` may do to `doc`, in `ACTIONS`' order. */
const may = (
  doc: DocumentOrigin,
  who: {
    userId?: string | null;
    level?: FolderLevel | null;
    uploads?: boolean;
  },
) =>
  ACTIONS.filter((action) =>
    mayDoToDocument(action, doc, {
      userId: "someone",
      level: "view",
      uploads: false,
      ...who,
    }),
  );

describe("levelAtLeast", () => {
  it("orders view, edit, manage, with no level below them all", () => {
    expect(levelAtLeast("manage", "edit")).toBe(true);
    expect(levelAtLeast("edit", "edit")).toBe(true);
    expect(levelAtLeast("view", "edit")).toBe(false);
    expect(levelAtLeast(null, "view")).toBe(false);
  });
});

describe("whose a file is", () => {
  it("tells a Drive folder copy from a file added by its link", () => {
    expect(isDriveFolderCopy(folderCopy)).toBe(true);
    expect(isDriveFolderCopy(linked)).toBe(false);
    expect(isDriveFolderCopy(upload)).toBe(false);
  });

  it("is whoever added it, never whoever connected the folder it came from", () => {
    expect(isOwnUpload(upload, "me")).toBe(true);
    expect(isOwnUpload(linked, "me")).toBe(true);
    expect(isOwnUpload(folderCopy, "me")).toBe(false);
    expect(isOwnUpload(upload, null)).toBe(false);
    expect(isOwnUpload({ uploaded_by: null }, null)).toBe(false);
  });
});

describe("mayDoToDocument", () => {
  it("gives each level what it reaches, on someone else's file", () => {
    expect(may(upload, { level: null })).toEqual([]);
    expect(may(upload, { level: "view", uploads: true })).toEqual([]);
    expect(may(upload, { level: "edit" })).toEqual([
      "rename",
      "move",
      "new-version",
      "delete",
    ]);
    expect(may(upload, { level: "manage" })).toEqual(ACTIONS);
  });

  it("gives its uploader all but pinning and deleting, and a new version only while they may upload", () => {
    const own = ["rename", "move", "new-version", "access", "readers"];
    expect(may(upload, { userId: "me", uploads: true })).toEqual(own);
    expect(may(upload, { userId: "me" })).toEqual(
      own.filter((action) => action !== "new-version"),
    );
  });

  it("leaves a Drive folder copy's name, place and existence to Drive", () => {
    expect(may(folderCopy, { level: "manage" })).toEqual([
      "access",
      "readers",
      "pin",
    ]);
    expect(may(folderCopy, { userId: "me", uploads: true })).toEqual([]);
  });

  it("moves and deletes a file added by its link, and lets whoever added it say who sees it", () => {
    expect(may(linked, { level: "manage" })).toEqual([
      "move",
      "access",
      "readers",
      "pin",
      "delete",
    ]);
    expect(may(linked, { userId: "me", uploads: true })).toEqual([
      "move",
      "access",
      "readers",
    ]);
  });

  it("only moves, pins and adds readers to minutes", () => {
    expect(may(minutes, { level: "manage" })).toEqual([
      "move",
      "readers",
      "pin",
    ]);
  });

  it("takes everything but a list on a file added to an event", () => {
    expect(may(eventFile, { level: "manage" })).toEqual(
      ACTIONS.filter((action) => action !== "access"),
    );
  });
});

describe("documentActionBlock", () => {
  it("says what about the file stops it", () => {
    expect(documentActionBlock("access", minutes)).toBe("minutes");
    expect(documentActionBlock("access", eventFile)).toBe("event");
    expect(documentActionBlock("rename", linked)).toBe("drive");
    expect(documentActionBlock("delete", linked)).toBeNull();
    expect(documentActionBlock("delete", folderCopy)).toBe("drive");
    expect(documentActionBlock("move", minutes)).toBeNull();
  });
});
