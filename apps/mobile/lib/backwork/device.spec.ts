import { createHash } from "node:crypto";
import * as FileSystem from "expo-file-system/legacy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BackworkBatch, type BackworkCalls } from "@repo/hooks/backwork-batch";
import { cantOpen, standInPage, type PageAnswers } from "@/test/backwork-page";
import { inMemoryDisk } from "@/test/disk";

const remote = vi.hoisted(() => ({ download: vi.fn(), forget: vi.fn() }));
vi.mock("@/lib/webview", () => ({ loadWebView: () => ({}) }));
vi.mock("@/lib/pdf-viewer/viewer-html", () => ({ readerHtml: () => "page" }));
vi.mock("@/lib/share-remote-file", () => ({
  downloadRemoteFile: remote.download,
  forgetRemoteFiles: remote.forget,
}));

import { phoneBackworkDevice, pickedFile, type PhoneFile } from "./device";
import { BackworkReader } from "./reader";

const PDF = "application/pdf";
const PAGE = { width: 600, height: 800 };
const NAME = { x: 10, y: 20, width: 100, height: 12 };
const signal = new AbortController().signal;

let files: Map<string, string>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  files = inMemoryDisk();
});
afterEach(() => void vi.useRealTimers());

const picked = (name: string, bytes: string, contentType = PDF): PhoneFile => {
  const uri = `file:///picked/${name}`;
  files.set(uri, bytes);
  return pickedFile({
    uri,
    name,
    path: name,
    size: bytes.length,
    contentType,
  });
};
const sha = (bytes: string) =>
  createHash("sha256").update(bytes, "latin1").digest("hex");

function setUp(answers: PageAnswers = {}) {
  const reader = new BackworkReader();
  const page = standInPage(reader, {
    open: () => [PAGE],
    read: ({ path }) => ({
      pages: [{ ...PAGE, chars: 900 }],
      found: {},
      words: "words",
      path,
    }),
    show: () => "jpeg",
    cover: () => null,
    ...answers,
  });
  const device = phoneBackworkDevice({
    reader,
    roster: async () => ["Jordan Vale"],
    draftFileUrl: async (id) => `https://storage.test/${id}`,
  });
  return { reader, page, device };
}
/** Lets the page answer, and no more time go by than that. */
const through = async <T>(work: Promise<T>): Promise<T> => {
  work.catch(() => undefined);
  await vi.advanceTimersByTimeAsync(100);
  return work;
};
const READ = { maxWords: 200, signal };

describe("the phone's Backwork files", () => {
  it("reads one on the page, with its bytes, hash and the chapter's names", async () => {
    const { device, page } = setUp();
    const bytes = "x".repeat(1_000_000);
    const file = picked("exam.pdf", bytes);
    await expect(through(device.read(file, READ))).resolves.toMatchObject({
      hash: sha(bytes),
      pages: [{ ...PAGE, chars: 900 }],
      words: "words",
    });
    expect(page.sent.get(file.key)).toBe(bytes);
    expect(page.asked.at(-1)).toMatchObject({
      what: "read",
      ask: { names: ["Jordan Vale"], path: "exam.pdf", maxWords: 200 },
    });
  });

  it("says a broken PDF can't be opened, and takes a photo it can't draw as it is", async () => {
    const { device } = setUp({
      open: () => {
        throw cantOpen();
      },
      words: ({ path }) => ({ words: "", path }),
    });
    await expect(
      through(device.read(picked("exam.pdf", "?"), READ)),
    ).rejects.toThrow("couldn't be opened");
    await expect(
      through(device.read(picked("board.gif", "?", "image/gif"), READ)),
    ).resolves.toMatchObject({ pages: null, hash: sha("?") });
  });

  it("takes only the opening words of a file with no pages", async () => {
    const { device, page } = setUp({
      words: ({ path }) => ({ words: "Lecture 1", path }),
    });
    const notes = picked("notes.txt", "Lecture 1", "text/plain");
    await expect(through(device.read(notes, READ))).resolves.toMatchObject({
      pages: null,
      words: "Lecture 1",
    });
    expect(page.asked.map(({ what }) => what)).toEqual(["words"]);
  });

  it("reads none while the chapter's names can't be had", async () => {
    const { reader } = setUp();
    const device = phoneBackworkDevice({
      reader,
      roster: async () => {
        throw new Error("offline");
      },
      draftFileUrl: async () => "",
    });
    await expect(
      through(device.read(picked("exam.pdf", "?"), READ)),
    ).rejects.toThrow("offline");
  });

  it("keeps a few files open at most, and lets one go when it is forgotten", async () => {
    const { device, page } = setUp();
    const all = [1, 2, 3, 4].map((n) => picked(`${n}.pdf`, `${n}`));
    for (const file of all) await through(device.pages(file, signal));
    expect(page.dropped).toEqual([all[0]!.key]);
    // Open still, so it isn't sent again.
    await through(device.page(all[3]!, 1, signal));
    expect(page.asked.filter(({ what }) => what === "open")).toHaveLength(4);
    device.forget(all[3]!);
    expect(page.dropped).toContain(all[3]!.key);
    expect(files.has("file:///picked/4.pdf")).toBe(false);
  });

  it("reads again what the page lost when its memory ran out", async () => {
    let reads = 0;
    const { device, reader } = setUp({
      read: ({ path }) => {
        reads += 1;
        if (reads === 1) reader.leave();
        return { pages: [], found: {}, words: "again", path };
      },
    });
    await expect(
      through(device.read(picked("exam.pdf", "?"), READ)),
    ).resolves.toMatchObject({ words: "again" });
  });

  it("takes the page down after a minute with nothing to do", async () => {
    const { device, reader } = setUp();
    await through(device.pages(picked("exam.pdf", "?"), signal));
    expect(reader.getPage()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reader.getPage()).toBeNull();
  });

  it("writes the covered copy to the phone, sends it, and erases it", async () => {
    const { device } = setUp();
    const file = picked("exam.pdf", "original");
    const cover = await through(
      device.cover(file, { 1: [NAME] }, { smaller: false, signal }),
    );
    expect(cover).toMatchObject({ size: 12, hash: sha("%PDF covered") });
    expect(files.get(cover.body as string)).toBe("%PDF covered");
    await through(
      device.put({
        signedUrl: "https://storage.test/1",
        body: cover.body,
        contentType: PDF,
        signal,
      }),
    );
    expect(
      vi.mocked(FileSystem.uploadAsync).mock.calls[0]!.slice(0, 2),
    ).toEqual(["https://storage.test/1", cover.body]);
    expect(files.has(cover.body as string)).toBe(false);
    expect(files.has("file:///picked/exam.pdf")).toBe(true);
  });

  it("fetches a saved draft's file once, when it is opened", async () => {
    const { device, page } = setUp();
    remote.download.mockImplementation(async ({ url }: { url: string }) => {
      files.set("file:///cache/d1.pdf", url);
      return { uri: "file:///cache/d1.pdf" };
    });
    const file = device.stored({ id: "d1", name: "e.pdf", contentType: PDF });
    expect(remote.download).not.toHaveBeenCalled();
    await through(device.pages(file, signal));
    await through(device.page(file, 1, signal));
    expect(remote.download).toHaveBeenCalledOnce();
    expect(page.sent.get(file.key)).toBe("https://storage.test/d1");
    device.forget(file);
    expect(remote.forget).toHaveBeenCalledWith("backwork-upload", "draft-d1");
  });
});

describe("a Student copy", () => {
  it("leaves the phone covered: never its own bytes, hash or name", async () => {
    const { device } = setUp({
      read: () => ({
        pages: [{ ...PAGE, chars: 900 }],
        found: { 1: [{ ...NAME, why: "member" }] },
        // As the page gives them back, the names taken out.
        words: "Midterm 2 Name:",
        path: "midterm 2.pdf",
      }),
      picture: () => ({ ...PAGE, image: "/9j/" }),
    });
    const student = {
      assignment_type: "Exam",
      document_variant: "Student Copy",
      title: "Midterm 2",
    } as const;
    const calls = {
      links: vi.fn(async (wanted: unknown[]) =>
        wanted.map((_, at) => ({
          signedUrl: `https://storage.test/up-${at}`,
          storagePath: `chapters/c/backwork/up-${at}/file.pdf`,
        })),
      ),
      save: vi.fn(async (saves: { storage_path: string }[]) =>
        saves.map(({ storage_path }) => ({
          storage_path,
          resource: {
            id: "saved-1",
            storage_path,
            is_redacted: true,
            created_at: "2027-01-01T00:00:00Z",
            draft_fields: student,
          },
        })),
      ),
      sort: vi.fn(async ({ files: asked }: { files: { ref: string }[] }) => ({
        status: "ok",
        files: asked.map(({ ref }) => ({ ref, fields: student, unsure: [] })),
      })),
      findNames: vi.fn(async (pages: { ref: string }[]) => ({
        status: "ok",
        pages: pages.map(({ ref }) => ({
          ref,
          boxes: [],
          sure: true,
          filled_in: true,
          heading: null,
        })),
      })),
      drafts: vi.fn(async () => []),
    };
    const batch = new BackworkBatch<PhoneFile>({
      device,
      calls: () => calls as unknown as BackworkCalls,
      guard: () => undefined,
      onChangeLost: vi.fn(),
      onSaved: vi.fn(),
    });
    const original = "%PDF Jordan Vale's own answers";
    batch.add([picked("jordan_vale midterm 2.pdf", original)], null);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(batch.getState().items[0]).toMatchObject({
      stage: "saved",
      covered: true,
    });

    const sent = vi.mocked(FileSystem.uploadAsync).mock.calls;
    expect(sent).toHaveLength(1);
    expect(sent[0]![1]).toMatch(/^file:\/\/\/cache\/backwork-upload-/);
    expect(calls.save.mock.calls[0]![0][0]).toMatchObject({
      file_hash: sha("%PDF covered"),
      is_redacted: true,
    });
    const told = JSON.stringify(
      [calls.links, calls.save, calls.sort, calls.findNames].map(
        ({ mock }) => mock.calls,
      ),
    );
    expect(told).not.toMatch(/jordan|vale/i);
    expect(told).not.toContain(sha(original));
  });
});
