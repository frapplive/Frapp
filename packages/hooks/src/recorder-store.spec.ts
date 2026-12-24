import { beforeEach, describe, expect, it } from "vitest";
import type { StoredRecording } from "./recorder-controller";
import { createRecorderStore, type RecorderKeyValue } from "./recorder-store";

/**
 * What a device writes down about its recordings, one per member and
 * chapter. It is read on every launch, so anything that isn't a whole,
 * current record reads as none.
 */
const KEY = "frapp.meeting-recorder.v1:user-1:chapter-1";
const recording: StoredRecording = {
  v: 1,
  userId: "user-1",
  chapterId: "chapter-1",
  subject: {
    meetingId: "meeting-1",
    eventName: "Chapter meeting",
    maxSeconds: 7200,
  },
  uri: "file:///documents/ExpoAudio/recording-1.aac",
  startedAt: 1,
  seconds: 30,
  stage: "recording",
  reason: "stopped",
};

const memory = new Map<string, string>();
const storage: RecorderKeyValue = {
  getItem: async (key) => memory.get(key) ?? null,
  setItem: async (key, value) => void memory.set(key, value),
  getAllKeys: async () => [...memory.keys()],
  removeItem: async (key) => void memory.delete(key),
};
const recorderStore = createRecorderStore(storage);
beforeEach(() => memory.clear());

describe("createRecorderStore", () => {
  it("reads back what it saved, and nothing once cleared", async () => {
    expect(await recorderStore.all()).toEqual([]);
    await recorderStore.save(recording);
    expect(await recorderStore.all()).toEqual([recording]);
    await recorderStore.clear({ userId: "user-1", chapterId: "chapter-1" });
    expect(await recorderStore.all()).toEqual([]);
  });

  it("keeps one recording per member and chapter, and leaves other keys alone", async () => {
    const theirs = { ...recording, userId: "user-2" };
    const elsewhere = { ...recording, chapterId: "chapter-2" };
    memory.set("some-other-setting", "1");
    await recorderStore.save(recording);
    await recorderStore.save(theirs);
    await recorderStore.save(elsewhere);
    expect(await recorderStore.all()).toHaveLength(3);
    await recorderStore.clear(theirs);
    expect(await recorderStore.all()).toEqual([recording, elsewhere]);
    expect(memory.has("some-other-setting")).toBe(true);
  });

  it("rejects when the phone's storage can't be read", async () => {
    const unreadable = createRecorderStore({
      ...storage,
      getAllKeys: () => Promise.reject(new Error("no")),
    });
    await expect(unreadable.all()).rejects.toThrow();
  });

  it("holds the file's place and length, and no upload signature", async () => {
    await recorderStore.save(recording);
    const raw = (await storage.getItem(KEY)) ?? "";
    expect(Object.keys(JSON.parse(raw) as object).sort()).toEqual([
      "chapterId",
      "reason",
      "seconds",
      "stage",
      "startedAt",
      "subject",
      "uri",
      "userId",
      "v",
    ]);
  });

  it.each([
    ["not JSON", "{"],
    ["another version", JSON.stringify({ ...recording, v: 2 })],
    ["a missing file", JSON.stringify({ ...recording, uri: undefined })],
    ["a missing meeting", JSON.stringify({ ...recording, subject: {} })],
    ["an unknown stage", JSON.stringify({ ...recording, stage: "uploading" })],
  ])("reads %s as no recording, and drops it", async (_name, raw) => {
    await storage.setItem(KEY, raw);
    expect(await recorderStore.all()).toEqual([]);
    expect(memory.has(KEY)).toBe(false);
  });
});
