/** @vitest-environment node */
import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, describe, expect, it } from "vitest";
import { openAudioStore, RECORDER_DB_NAME } from "./audio-store";

/**
 * Where a browser keeps a recording (#8011), against a real IndexedDB: what
 * is written each second is what is read back to send, whatever happened to
 * the tab in between.
 */
const piece = (...bytes: number[]) => new Blob([new Uint8Array(bytes)]);
const bytesOf = async (blob: Blob) => [
  ...new Uint8Array(await blob.arrayBuffer()),
];

afterEach(async () => {
  const files = await openAudioStore();
  files.purge([]);
  await files.settled();
});

describe("a recording kept in the browser", () => {
  it("reads back any stretch of what was written, across its pieces", async () => {
    const files = await openAudioStore();
    await files.create("a", "audio/webm");
    await files.append("a", piece(1, 2, 3), 1);
    await files.append("a", piece(4, 5), 2);
    await files.append("a", piece(6, 7, 8, 9), 3);
    expect(files.get("a")).toEqual({
      uri: "a",
      mimeType: "audio/webm",
      bytes: 9,
      seconds: 3,
    });
    expect(await bytesOf(await files.read("a", 0, 9))).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
    expect(await bytesOf(await files.read("a", 2, 7))).toEqual([3, 4, 5, 6, 7]);
    expect(await bytesOf(await files.read("a", 5, 9))).toEqual([6, 7, 8, 9]);
  });

  it("is there for the next page that opens it, up to its last piece", async () => {
    const before = await openAudioStore();
    await before.create("a", "audio/mp4");
    await before.append("a", piece(1, 2), 1);
    const after = await openAudioStore();
    expect(after.get("a")).toMatchObject({ bytes: 2, mimeType: "audio/mp4" });
    expect(await bytesOf(await after.read("a", 0, 2))).toEqual([1, 2]);
  });

  it("ends the file at a piece that couldn't be written, never past a hole", async () => {
    const files = await openAudioStore();
    await files.create("a", "audio/webm");
    await files.append("a", piece(1, 2), 1);
    const broken = piece(3);
    broken.arrayBuffer = async () => {
      throw new Error("The disk is full.");
    };
    await expect(files.append("a", broken, 2)).rejects.toThrow("disk is full");
    await files.append("a", piece(4), 3);
    expect(files.get("a")).toMatchObject({ bytes: 2, seconds: 1 });
    expect(await bytesOf(await files.read("a", 0, 9))).toEqual([1, 2]);
  });

  it("removes one recording's audio and leaves the other's", async () => {
    const files = await openAudioStore();
    for (const uri of ["a", "b", "c"]) {
      await files.create(uri, "audio/webm");
      await files.append(uri, piece(1), 1);
    }
    files.remove("a");
    files.purge(["c"]);
    // Gone at once to whoever asks, and off the disk once it is done.
    expect(files.get("a")).toBeNull();
    expect(files.get("b")).toBeNull();
    await files.settled();
    const db = await new Dexie(RECORDER_DB_NAME).open();
    expect(await db.table("files").toCollection().primaryKeys()).toEqual(["c"]);
    expect(await db.table("pieces").toCollection().primaryKeys()).toEqual([
      ["c", 0],
    ]);
    db.close();
  });
});
