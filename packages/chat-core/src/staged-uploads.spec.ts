import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FailedUploadsNotice } from "./failed-uploads-notice";
import {
  type NewStagedUpload,
  sayFailedUploads,
  type StagedUploadResult,
  stagedUploads,
} from "./staged-uploads";

type Own = { name: string; poster?: string };

const ONE = "general";
const TWO = "events";
const claim = (name: string) => ({
  storagePath: name,
  filename: name,
  contentType: "image/jpeg",
  byteSize: 1,
});
const attached = (name: string): StagedUploadResult => ({
  status: "attached",
  attachment: claim(name),
});
const refused = (reason: string, retryable = false): StagedUploadResult => ({
  status: "refused",
  reason,
  retryable,
});

/** A file whose upload the test settles by hand. */
function file(name: string) {
  type Upload = NewStagedUpload<Own>["upload"];
  const runs: {
    given: Parameters<Upload>;
    settle: (result: StagedUploadResult) => void;
  }[] = [];
  const cancel = vi.fn();
  const upload = vi.fn<Upload>(
    (...given) =>
      new Promise((resolve) => runs.push({ given, settle: resolve })),
  );
  return {
    picked: { name, upload, cancel },
    upload,
    cancel,
    run: (index = 0) => runs[index]!,
    settle: async (result: StagedUploadResult, index = 0) => {
      runs[index]!.settle(result);
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
}

const release = vi.fn();
let staged: ReturnType<typeof stagedUploads<Own>>;
const stage = (scope: string, ...files: ReturnType<typeof file>[]) =>
  staged.stage(
    scope,
    files.map(({ picked }) => picked),
  );
const names = (scope: string) => staged.rowsIn(scope).map(({ name }) => name);
const keyOf = (name: string) =>
  staged.all().find((row) => row.name === name)!.key;

beforeEach(() => {
  release.mockReset();
  staged = stagedUploads<Own>({ release });
});

describe("stagedUploads (#8742)", () => {
  it("stages what was picked and carries its claim once it is in", async () => {
    const a = file("a");
    const heard = vi.fn();
    staged.subscribe(heard);
    stage(ONE, a);
    expect(heard).toHaveBeenCalledWith(ONE);
    const [row] = staged.rowsIn(ONE);
    expect(row).toEqual({
      key: row!.key,
      name: "a",
      status: "uploading",
      progress: 0,
      attachment: null,
      reason: null,
      retryable: false,
    });
    const [onProgress, , draw] = a.run().given;
    onProgress(0.4);
    draw({ poster: "p" });
    expect(staged.rowsIn(ONE)[0]).toMatchObject({ progress: 0.4, poster: "p" });
    // Too little to draw.
    const drawn = staged.rowsIn(ONE);
    onProgress(0.41);
    expect(staged.rowsIn(ONE)).toBe(drawn);
    await a.settle(attached("a"));
    expect(staged.rowsIn(ONE)[0]).toMatchObject({
      status: "ready",
      progress: 1,
      attachment: claim("a"),
      poster: "p",
    });
    // In, so there is no upload left to cancel.
    staged.remove([keyOf("a")]);
    expect(a.cancel).not.toHaveBeenCalled();
    expect(staged.rowsIn(ONE)).toBe(staged.rowsIn(null));
  });

  it("answers the same empty list while nothing waits, and tells nobody of an empty pick or take", () => {
    const heard = vi.fn();
    staged.subscribe(heard);
    staged.stage(ONE, []);
    staged.take(ONE);
    expect(heard).not.toHaveBeenCalled();
    expect(staged.rowsIn(ONE)).toBe(staged.rowsIn(null));
  });

  it("stops telling a listener that left", () => {
    const heard = vi.fn();
    staged.subscribe(heard)();
    stage(ONE, file("a"));
    expect(heard).not.toHaveBeenCalled();
  });

  it("starts every upload at once, unless the app holds some back", async () => {
    const all = ["1", "2", "3", "4", "5"].map(file);
    stage(ONE, ...all);
    expect(all.every(({ upload }) => upload.mock.calls.length === 1)).toBe(
      true,
    );

    staged = stagedUploads<Own>({ atOnce: 2 });
    const [a, b, c, d] = ["a", "b", "c", "d"].map(file);
    const other = file("other");
    stage(ONE, a!, b!, c!, d!);
    stage(TWO, other);
    expect(c!.upload).not.toHaveBeenCalled();
    expect(other.upload).toHaveBeenCalled();
    await a!.settle(attached("a"));
    expect(c!.upload).toHaveBeenCalled();
    expect(d!.upload).not.toHaveBeenCalled();
    // A removed one gives its slot back once, though it still answers.
    staged.remove([keyOf("b")]);
    expect(d!.upload).toHaveBeenCalled();
    const e = file("e");
    stage(ONE, e);
    await b!.settle(attached("b"));
    expect(e.upload).not.toHaveBeenCalled();
  });

  it("forgets a removed file, whatever its upload still answers", async () => {
    const [a, b] = ["a", "b"].map(file);
    stage(ONE, a!, b!);
    const [onProgress, signal, draw] = a!.run().given;
    staged.remove([keyOf("a")]);
    expect(signal.aborted).toBe(true);
    expect(a!.cancel).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(
      expect.objectContaining({ name: "a" }),
    );
    const before = staged.rowsIn(ONE);
    onProgress(0.9);
    draw({ poster: "late" });
    await a!.settle(attached("a"));
    expect(staged.rowsIn(ONE)).toBe(before);
    expect(names(ONE)).toEqual(["b"]);
    expect(b!.run().given[1].aborted).toBe(false);
  });

  it("tries a failed one again once, however often it is asked, and nothing else", async () => {
    const a = file("a");
    stage(ONE, a);
    const key = keyOf("a");
    staged.retry(key);
    expect(a.upload).toHaveBeenCalledTimes(1);
    a.run().given[0](0.5);
    await a.settle(refused("No signal", true));
    expect(staged.rowsIn(ONE)[0]).toMatchObject({
      status: "failed",
      reason: "No signal",
      retryable: true,
    });
    staged.retry(key);
    staged.retry(key);
    expect(a.upload).toHaveBeenCalledTimes(2);
    expect(staged.rowsIn(ONE)[0]).toMatchObject({
      status: "uploading",
      progress: 0,
      reason: null,
      retryable: false,
    });
    await a.settle({ status: "cancelled" }, 1);
    expect(staged.rowsIn(ONE)[0]).toMatchObject({
      status: "failed",
      reason: null,
      retryable: true,
    });
  });

  it("takes files for a send without letting them go, and puts them back ahead of newer ones", async () => {
    const [a, b, c] = ["a", "b", "c"].map(file);
    stage(ONE, a!, b!);
    await a!.settle(attached("a"));
    const ready = staged.take(
      ONE,
      (row): row is typeof row => row.status === "ready",
    );
    expect(ready.map(({ name }) => name)).toEqual(["a"]);
    expect(names(ONE)).toEqual(["b"]);
    expect(b!.run().given[1].aborted).toBe(false);
    stage(ONE, c!);
    staged.putBack(ONE, ready);
    expect(names(ONE)).toEqual(["a", "b", "c"]);
    const all = staged.take(ONE);
    expect(all).toHaveLength(3);
    expect(names(ONE)).toEqual([]);
    expect(release).not.toHaveBeenCalled();
    staged.drop(all);
    expect(release).toHaveBeenCalledTimes(3);
    expect(b!.run().given[1].aborted).toBe(true);
    expect(staged.take(null)).toEqual([]);
  });

  it("drops everything at once, and takes nothing that was opened before", async () => {
    staged = stagedUploads<Own>({ atOnce: 1, release });
    const [a, queued, sent, late] = ["a", "queued", "sent", "late"].map(file);
    stage(TWO, sent!);
    await sent!.settle(attached("sent"));
    const taken = staged.take(TWO);
    stage(ONE, a!, queued!);
    const before = staged.era();
    const heard = vi.fn();
    staged.subscribe(heard);
    staged.dropAll();
    expect(heard).toHaveBeenCalledWith(null);
    expect(staged.all()).toEqual([]);
    expect(a!.run().given[1].aborted).toBe(true);
    expect(queued!.cancel).toHaveBeenCalledTimes(1);
    expect(queued!.upload).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(2);

    staged.stage(ONE, [late!.picked], before);
    staged.putBack(ONE, taken, before);
    expect(late!.cancel).toHaveBeenCalledTimes(1);
    expect(late!.upload).not.toHaveBeenCalled();
    expect(staged.all()).toEqual([]);
    // Nowhere to wait: let go the same way.
    staged.stage(null, [late!.picked]);
    expect(late!.cancel).toHaveBeenCalledTimes(2);
  });
});

describe("sayFailedUploads (#8544)", () => {
  it("counts what can be tried again, and takes a refused one off with why", async () => {
    const said: unknown[] = [];
    const notice: FailedUploadsNotice = {
      update: (failed) => said.push(["update", failed]),
      refused: (upload) => said.push(["refused", upload]),
      close: vi.fn(),
    };
    staged.subscribe(() =>
      sayFailedUploads(
        staged,
        staged.all(),
        ({ name }) => ({ name, photo: name !== "doc" }),
        notice,
      ),
    );
    const [a, doc, going] = ["a", "doc", "going"].map(file);
    stage(ONE, a!, going!);
    stage(TWO, doc!);
    said.length = 0;
    const key = keyOf("a");
    await a!.settle(refused("No signal", true));
    expect(said).toEqual([["update", [{ key, photo: true }]]]);
    said.length = 0;
    await doc!.settle(refused("Too big"));
    expect(names(TWO)).toEqual([]);
    expect(said).toEqual([
      ["update", [{ key, photo: true }]],
      ["refused", { name: "doc", photo: false, why: "Too big" }],
    ]);
  });
});
