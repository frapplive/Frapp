import { describe, expect, it } from "vitest";
import { buildResourceIndex } from "./resources-browse";
import {
  BURST_MIN_FILES,
  BURST_WINDOW_DAYS,
  CHANGED_LATELY_DAYS,
  burstTitle,
  changedLately,
} from "./resources-changed";
import {
  documentRow,
  driveCopy,
  driveFolder,
  folderRow,
  type DocumentRow,
} from "./resources-fixtures";

const NOW = new Date("2026-11-28T17:00:00Z");
const DRIVE = "Northfield Drive";
const FALL = `${DRIVE} / Committees / Stewardship / Fall 2026`;
const RECEIPTS = `${FALL} / Receipts`;

const FOLDERS = [
  driveFolder(DRIVE),
  driveFolder(`${DRIVE} / Committees`),
  driveFolder(`${DRIVE} / Committees / Stewardship`),
  driveFolder(FALL),
  driveFolder(RECEIPTS),
  folderRow("Minutes", { minutes_series_key: "root" }),
];

/** `count` receipt photos, a day apart, the newest at `newest`. */
function receipts(count: number, newest: string): DocumentRow[] {
  const start = Date.parse(newest);
  return Array.from({ length: count }, (_, i) =>
    driveCopy(
      `IMG_${String(count - i).padStart(4, "0")}`,
      RECEIPTS,
      new Date(start - i * 12 * 3_600_000).toISOString(),
      { content_type: "image/jpeg" },
    ),
  );
}

function rowsFor(documents: DocumentRow[], days?: number) {
  return changedLately(buildResourceIndex(FOLDERS, documents), {
    now: NOW,
    days,
  });
}

describe("changedLately", () => {
  it("reads as R4Docs does: a sheet, minutes, and thirteen receipt photos as one row", () => {
    const sheet = driveCopy(
      "F26 Stewardship Transactions",
      FALL,
      "2026-11-27T15:00:00Z",
      { content_type: "application/vnd.ms-excel" },
    );
    const minutes = documentRow("Recording Committee Meeting", {
      folder: "Minutes",
      storage_path: null,
      uploaded_by: null,
      content_type: null,
      meeting_id: "meeting-1",
      created_at: "2026-11-20T23:00:00Z",
    });
    const old = driveCopy("Bylaws 2010", FALL, "2010-03-01T00:00:00Z");
    const rows = rowsFor([
      old,
      ...receipts(13, "2026-11-12T18:00:00Z"),
      minutes,
      sheet,
    ]);

    expect(rows.map((row) => row.type)).toEqual(["file", "file", "burst"]);
    expect(rows[0]).toMatchObject({
      doc: sheet,
      kind: "spreadsheet",
      where: "Committees / Stewardship / Fall 2026",
      changedAt: "2026-11-27T15:00:00Z",
    });
    expect(rows[1]).toMatchObject({
      doc: minutes,
      kind: "minutes",
      where: "Minutes",
    });
    const burst = rows[2]!;
    if (burst.type !== "burst") throw new Error("expected a burst");
    expect(burstTitle(burst)).toBe("13 images added to Receipts");
    expect(burst.where).toBe("Committees / Stewardship / Fall 2026 / Receipts");
    expect(burst.changedAt).toBe("2026-11-12T18:00:00.000Z");
    expect(burst.docs).toHaveLength(13);
    expect(burst.docs[0]!.title).toBe("IMG_0013");
  });

  it("opens the burst's folder by its place's key", () => {
    const index = buildResourceIndex(
      FOLDERS,
      receipts(3, "2026-11-20T00:00:00Z"),
    );
    const [burst] = changedLately(index, { now: NOW });
    if (burst?.type !== "burst") throw new Error("expected a burst");
    expect(index.byKey.get(burst.folderKey)?.label).toBe("Receipts");
  });

  it(`leaves fewer than ${BURST_MIN_FILES} of a kind as their own rows`, () => {
    const rows = rowsFor(receipts(2, "2026-11-20T00:00:00Z"));
    expect(rows.map((row) => row.type)).toEqual(["file", "file"]);
  });

  it("does not fold files of different kinds, or in different folders, together", () => {
    const rows = rowsFor([
      ...receipts(2, "2026-11-20T00:00:00Z"),
      driveCopy("Scan", RECEIPTS, "2026-11-19T00:00:00Z"),
      driveCopy("IMG_9000", FALL, "2026-11-19T06:00:00Z", {
        content_type: "image/jpeg",
      }),
    ]);
    expect(rows.every((row) => row.type === "file")).toBe(true);
    expect(rows).toHaveLength(4);
  });

  it(`starts a new run past ${BURST_WINDOW_DAYS} days from a burst's newest file`, () => {
    const rows = rowsFor([
      ...receipts(3, "2026-11-26T00:00:00Z"),
      // Eight days before the newest: outside its run, and alone.
      driveCopy("IMG_0000", RECEIPTS, "2026-11-18T00:00:00Z", {
        content_type: "image/jpeg",
      }),
    ]);
    expect(rows.map((row) => row.type)).toEqual(["burst", "file"]);
    expect(rows[0]!.type === "burst" && rows[0]!.docs.length).toBe(3);
  });

  it("finds a burst that doesn't start at the folder's newest file", () => {
    const at = (title: string, hoursAgo: number) =>
      driveCopy(
        title,
        RECEIPTS,
        new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString(),
        { content_type: "image/jpeg" },
      );
    // Today, then three within a week of each other, a day and more back.
    const rows = rowsFor([
      at("Today", 1),
      at("A", 24),
      at("B", 7.5 * 24),
      at("C", 8 * 24),
    ]);
    expect(rows.map((row) => row.type)).toEqual(["file", "burst"]);
    expect(
      rows[1]!.type === "burst" && rows[1]!.docs.map((d) => d.title),
    ).toEqual(["A", "B", "C"]);
  });

  it("counts a file changed exactly seven days before the newest", () => {
    const at = (title: string, daysAgo: number) =>
      driveCopy(
        title,
        RECEIPTS,
        new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(),
        { content_type: "image/jpeg" },
      );
    expect(
      rowsFor([at("A", 1), at("B", 2), at("C", 8)]).map((r) => r.type),
    ).toEqual(["burst"]);
  });

  it("never folds minutes or files at the top level", () => {
    const top = [1, 2, 3].map((n) =>
      documentRow(`Flyer ${n}`, { created_at: `2026-11-2${n}T00:00:00Z` }),
    );
    const minutes = [1, 2, 3].map((n) =>
      documentRow("Chapter", {
        folder: "Minutes",
        storage_path: null,
        content_type: null,
        meeting_id: `meeting-${n}`,
        created_at: `2026-11-1${n}T00:00:00Z`,
      }),
    );
    const rows = rowsFor([...top, ...minutes]);
    expect(rows.every((row) => row.type === "file")).toBe(true);
    expect(rows.map((row) => row.type === "file" && row.where)).toEqual([
      null,
      null,
      null,
      "Minutes",
      "Minutes",
      "Minutes",
    ]);
  });

  it(`reaches back ${CHANGED_LATELY_DAYS} days by default, or as far as asked`, () => {
    const documents = [
      driveCopy("Inside", FALL, "2026-10-30T00:00:00Z"),
      driveCopy("Outside", FALL, "2026-10-28T00:00:00Z"),
    ];
    expect(
      rowsFor(documents).map((row) => row.type === "file" && row.doc.title),
    ).toEqual(["Inside"]);
    expect(rowsFor(documents, 365)).toHaveLength(2);
  });

  it("goes by the Drive file's own time, not when sync copied it", () => {
    // Copied yesterday, last changed in 2018.
    const rows = rowsFor([
      driveCopy("Old exam", FALL, "2018-05-02T00:00:00Z", {
        created_at: "2026-11-27T12:00:00Z",
      }),
    ]);
    expect(rows).toEqual([]);
  });

  it("skips a row whose time can't be read", () => {
    expect(rowsFor([documentRow("Odd", { created_at: "not a date" })])).toEqual(
      [],
    );
  });
});

describe("burstTitle", () => {
  it("names the kind in the plural, and one of it in the singular", () => {
    expect(
      burstTitle({ kind: "pdf", docs: [1, 2, 3], folderLabel: "Scans" }),
    ).toBe("3 PDFs added to Scans");
    expect(burstTitle({ kind: "other", docs: [1], folderLabel: "Misc" })).toBe(
      "1 file added to Misc",
    );
  });
});
