import { describe, expect, it, vi } from "vitest";
import {
  FolderImport,
  IMPORT_FOLDER_GONE,
  duplicateReasons,
  isIncluded,
  type ConfirmRequest,
  type ImportDeps,
  type MintRequest,
} from "./folder-import-session";
import type { ItemStatus } from "@/lib/bulk-upload/queue";
import {
  SignedUploadTimeoutError,
  UPLOAD_TIMED_OUT_COPY,
} from "@repo/hooks/put-signed-upload";
import { OFFLINE_COPY } from "@repo/validation";

/**
 * Waits until every item has reached one of `statuses`, however long the
 * reads, hashes and batched calls take: a fixed sleep false-fails on a loaded
 * runner. Waiting for the end state, not for the first call, means a stray
 * extra call has already happened by the time the counts are checked.
 */
const reached = (run: FolderImport, statuses: readonly ItemStatus[]) =>
  vi.waitFor(() => {
    const items = run.getSnapshot().queue.items;
    expect(items.every((it) => statuses.includes(it.status))).toBe(true);
  });
/** Every file read and hashed, ready for Import or failed. */
const prepared = (run: FolderImport) => reached(run, ["ready", "failed"]);
/** Every file Import sent on uploaded and filed, or failed. */
const settled = (run: FolderImport) => reached(run, ["done", "failed"]);

function file(path: string, body = path, type = "application/pdf"): File {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const f = new File([body], name, { type });
  Object.defineProperty(f, "webkitRelativePath", { value: path });
  return f;
}

const CONTEXT = {
  typeOptions: ["Bylaws", "Minutes", "Budget"],
  folders: [{ id: "f-gov", name: "Governance" }],
  documents: [
    {
      title: "Old budget",
      storage_path: "chapters/c/documents/1/budget.pdf",
      byte_size: 6,
      document_type: "Budget",
      folder: null,
    },
  ],
};

function harness(overrides: Partial<ImportDeps> = {}) {
  let n = 0;
  const deps: ImportDeps = {
    mint: vi.fn(async (files: MintRequest[]) =>
      files.map((f) => {
        n += 1;
        return {
          upload_url: `https://put/${n}`,
          storage_path: `chapters/c/documents/${n}/${f.filename}`,
        };
      }),
    ),
    put: vi.fn(async () => undefined),
    confirm: vi.fn(async (docs: ConfirmRequest[]) =>
      docs.map((d) => ({ storage_path: d.storage_path })),
    ),
    folderNameNow: vi.fn(
      async (id: string | null) =>
        CONTEXT.folders.find((folder) => folder.id === id)?.name,
    ),
    assertChapter: vi.fn(),
    sleep: vi.fn(async () => undefined),
    confirmWaitMs: 5,
    ...overrides,
  };
  return { deps, run: new FolderImport(deps) };
}

describe("FolderImport", () => {
  it("leaves out what Documents can't take and suggests the rest", () => {
    const { run } = harness();
    run.add(
      [
        file("Chapter/Governance/bylaws.pdf"),
        file("Chapter/Media/clip.mov", "x", "video/quicktime"),
      ],
      CONTEXT,
    );
    const view = run.getSnapshot();
    expect(view.leftOut).toEqual([
      { path: "Chapter/Media/clip.mov", reason: "type" },
    ]);
    expect(view.rows).toHaveLength(1);
    expect(view.rows[0]).toMatchObject({
      title: "Bylaws",
      documentType: "Bylaws",
      folder: { id: "f-gov", name: "Governance" },
    });
    expect(view.rows[0]!.id).not.toBe("");
  });

  it("flags the same bytes twice and a likely copy in Documents, and leaves both out by default", async () => {
    const { run } = harness();
    run.add(
      [
        file("A/minutes.pdf", "same"),
        file("A/minutes copy.pdf", "same"),
        file("A/budget.pdf", "123456"),
      ],
      CONTEXT,
    );
    await prepared(run);
    const view = run.getSnapshot();
    const reasons = duplicateReasons(view.rows, view.queue);
    const [first, copy, budget] = view.rows;
    expect(reasons.get(first!.id)).toBeUndefined();
    expect(reasons.get(copy!.id)).toBe("in-import");
    expect(reasons.get(budget!.id)).toBe("in-library");
    expect(isIncluded(copy!, reasons.get(copy!.id))).toBe(false);
    expect(isIncluded({ ...copy!, include: true }, "in-import")).toBe(true);
  });

  it("uploads and files what's kept on Import, in shared batches", async () => {
    const { run, deps } = harness();
    run.add(
      [
        file("Drop/Governance/bylaws.pdf", "b"),
        file("Drop/Governance/policy.pdf", "p"),
        file("Drop/budget.pdf", "123456"),
      ],
      CONTEXT,
    );
    await prepared(run);
    const policy = run.getSnapshot().rows[1]!;
    run.update(policy.id, { title: "Risk policy", documentType: "" });

    expect(run.apply(CONTEXT.folders)).toBe(2);
    await settled(run);

    // One mint and one confirm for both; the likely copy was left out.
    expect(deps.mint).toHaveBeenCalledTimes(1);
    expect(deps.confirm).toHaveBeenCalledTimes(1);
    const filed = vi.mocked(deps.confirm).mock.calls[0]![0];
    expect(filed.map((d) => [d.title, d.folder, d.document_type])).toEqual([
      ["Bylaws", "Governance", "Bylaws"],
      ["Risk policy", "Governance", undefined],
    ]);
    const statuses = run.getSnapshot().queue.items.map((it) => it.status);
    expect(statuses).toEqual(["done", "done"]);
  });

  it("words an upload that got no answer for members, and retries it (#5402)", async () => {
    let failWith: Error | null = new SignedUploadTimeoutError(60_000);
    const { run, deps } = harness({
      put: vi.fn(async () => {
        if (failWith) throw failWith;
      }),
    });
    run.add([file("Drop/bylaws.pdf")], CONTEXT);
    await prepared(run);
    run.apply(CONTEXT.folders);
    await settled(run);
    let item = run.getSnapshot().queue.items[0]!;
    expect(item.status).toBe("failed");
    expect(item.error).toBe(UPLOAD_TIMED_OUT_COPY);
    // The queue's signal reaches the PUT, so a dropped upload stops its fetch.
    expect(vi.mocked(deps.put).mock.calls[0]![0].signal).toBeInstanceOf(
      AbortSignal,
    );

    // A dropped connection says so, never the browser's "Failed to fetch".
    failWith = new TypeError("Failed to fetch");
    run.retry(item.id);
    await settled(run);
    item = run.getSnapshot().queue.items[0]!;
    expect(item.error).toBe(OFFLINE_COPY);

    failWith = null;
    run.retry(item.id);
    await settled(run);
    expect(run.getSnapshot().queue.items[0]!.status).toBe("done");
  });

  it("marks a file the server refused, with its reason, and retries it", async () => {
    let refuse = true;
    const { run } = harness({
      confirm: vi.fn(async (docs: ConfirmRequest[]) =>
        docs.map((d) =>
          refuse
            ? { storage_path: d.storage_path, error: "Type list is full" }
            : { storage_path: d.storage_path },
        ),
      ),
    });
    run.add([file("Drop/bylaws.pdf")], CONTEXT);
    await prepared(run);
    run.apply(CONTEXT.folders);
    await settled(run);
    const item = run.getSnapshot().queue.items[0]!;
    expect(item.status).toBe("failed");
    expect(item.error).toBe("Type list is full");

    refuse = false;
    run.retry(item.id);
    await settled(run);
    expect(run.getSnapshot().queue.items[0]!.status).toBe("done");
  });

  it("waits and retries a batch the API rate-limits", async () => {
    let calls = 0;
    const { run, deps } = harness({
      mint: vi.fn(async (files: MintRequest[]) => {
        calls += 1;
        if (calls === 1) throw { statusCode: 429 };
        return files.map((f, i) => ({
          upload_url: `https://put/${i}`,
          storage_path: `chapters/c/documents/${i}/${f.filename}`,
        }));
      }),
    });
    run.add([file("Drop/bylaws.pdf")], CONTEXT);
    await prepared(run);
    run.apply(CONTEXT.folders);
    await settled(run);
    expect(deps.sleep).toHaveBeenCalledWith(15_000);
    expect(run.getSnapshot().queue.items[0]!.status).toBe("done");
  });

  it("reports the 429 it stops waiting out, and only that one (#5939)", async () => {
    const gaveUp = vi.fn();
    const { run, deps } = harness({
      mint: vi.fn(async () => {
        throw { statusCode: 429 };
      }),
      onRateLimitGaveUp: gaveUp,
    });
    run.add([file("Drop/bylaws.pdf")], CONTEXT);
    await prepared(run);
    run.apply(CONTEXT.folders);
    await settled(run);
    expect(deps.sleep).toHaveBeenCalledTimes(3);
    expect(gaveUp).toHaveBeenCalledTimes(1);
    expect(gaveUp).toHaveBeenCalledWith({ statusCode: 429 });
    expect(run.getSnapshot().queue.items[0]!.status).toBe("failed");
  });

  it("moves a whole group to another folder", () => {
    const { run } = harness();
    run.add(
      [file("Drop/Rush/a.pdf"), file("Drop/Rush/b.pdf"), file("Drop/x.pdf")],
      CONTEXT,
    );
    const rush = run.getSnapshot().rows.slice(0, 2);
    run.moveGroup(
      rush.map((r) => r.id),
      { id: null, name: "Recruitment" },
    );
    expect(run.getSnapshot().rows.map((r) => r.folder.name)).toEqual([
      "Recruitment",
      "Recruitment",
      "Drop",
    ]);
  });

  it("files under the folder's name at that moment", async () => {
    const { run, deps } = harness({
      folderNameNow: vi.fn(async () => "Rules"),
    });
    run.add([file("Drop/Governance/bylaws.pdf")], CONTEXT);
    await prepared(run);
    run.apply(CONTEXT.folders);
    await settled(run);
    expect(deps.folderNameNow).toHaveBeenCalledWith("f-gov");
    expect(vi.mocked(deps.confirm).mock.calls[0]![0][0]!.folder).toBe("Rules");
  });

  it("files nothing in a folder deleted on the way, and the next try files at the top", async () => {
    const { run, deps } = harness({
      folderNameNow: vi.fn(async () => undefined),
    });
    run.add([file("Drop/Governance/bylaws.pdf")], CONTEXT);
    await prepared(run);
    run.apply(CONTEXT.folders);
    await settled(run);
    const item = run.getSnapshot().queue.items[0]!;
    expect([item.status, item.error]).toEqual(["failed", IMPORT_FOLDER_GONE]);
    expect(deps.confirm).not.toHaveBeenCalled();

    run.retry(item.id);
    await settled(run);
    expect(run.getSnapshot().queue.items[0]!.status).toBe("done");
    expect(vi.mocked(deps.confirm).mock.calls[0]![0][0]).not.toHaveProperty(
      "folder",
    );
    expect(deps.put).toHaveBeenCalledTimes(1);
  });

  it("re-files the same stored file after a failed filing call, never a second copy", async () => {
    let failOnce = true;
    const { run, deps } = harness({
      confirm: vi.fn(async (docs: ConfirmRequest[]) => {
        if (failOnce) {
          failOnce = false;
          throw { statusCode: 500 };
        }
        return docs.map((d) => ({ storage_path: d.storage_path }));
      }),
    });
    run.add([file("Drop/bylaws.pdf")], CONTEXT);
    await prepared(run);
    run.apply(CONTEXT.folders);
    await settled(run);
    const item = run.getSnapshot().queue.items[0]!;
    expect(item.status).toBe("failed");

    run.retry(item.id);
    await settled(run);

    expect(run.getSnapshot().queue.items[0]!.status).toBe("done");
    expect(deps.mint).toHaveBeenCalledTimes(1);
    expect(deps.put).toHaveBeenCalledTimes(1);
    const paths = vi
      .mocked(deps.confirm)
      .mock.calls.map(([docs]) => docs[0]!.storage_path);
    expect(paths).toHaveLength(2);
    expect(paths[1]).toBe(paths[0]);
  });

  it("mints links ahead in full batches of 25 at Import", async () => {
    const { run, deps } = harness();
    run.add(
      Array.from({ length: 30 }, (_, i) => file(`Drop/f${i}.pdf`, `body ${i}`)),
      CONTEXT,
    );
    await prepared(run);
    expect(run.apply(CONTEXT.folders)).toBe(30);
    await settled(run);
    expect(
      vi.mocked(deps.mint).mock.calls.map(([files]) => files.length),
    ).toEqual([25, 5]);
  });

  it("fails a refused batch's files at their upload, with no unhandled rejection (FRAPP-WEB-Q)", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      // The second batch fails while the first one's uploads are still on
      // the wire, so its files' tickets reject before anything awaits them.
      let mints = 0;
      const { run } = harness({
        mint: vi.fn(async (files: MintRequest[]) => {
          mints += 1;
          if (mints > 1)
            throw { statusCode: 500, message: "Too many connections" };
          return files.map((f, i) => ({
            upload_url: `https://put/${i}`,
            storage_path: `chapters/c/documents/${i}/${f.filename}`,
          }));
        }),
        put: vi.fn(
          () => new Promise<undefined>((resolve) => setTimeout(resolve, 20)),
        ),
      });
      run.add(
        Array.from({ length: 30 }, (_, i) =>
          file(`Drop/f${i}.pdf`, `body ${i}`),
        ),
        CONTEXT,
      );
      await prepared(run);
      run.apply(CONTEXT.folders);
      await settled(run);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(
        run.getSnapshot().queue.items.filter((it) => it.status === "failed"),
      ).toHaveLength(5);
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("drops a file that couldn't be read at Import, so progress can finish", async () => {
    const { run } = harness();
    const broken = file("Drop/broken.pdf");
    Object.defineProperty(broken, "arrayBuffer", {
      value: () => Promise.reject(new Error("moved")),
    });
    run.add([file("Drop/bylaws.pdf"), broken], CONTEXT);
    await prepared(run);
    expect(run.apply(CONTEXT.folders)).toBe(1);
    await settled(run);
    expect(run.getSnapshot().queue.items.map((it) => it.status)).toEqual([
      "done",
    ]);
  });

  it("files nothing once the chapter or account has changed", async () => {
    const { run, deps } = harness({
      assertChapter: vi.fn(() => {
        throw new Error("You switched chapters or accounts");
      }),
    });
    run.add([file("Drop/bylaws.pdf")], CONTEXT);
    await prepared(run);
    run.apply(CONTEXT.folders);
    await settled(run);
    expect(deps.put).not.toHaveBeenCalled();
    expect(deps.confirm).not.toHaveBeenCalled();
    expect(run.getSnapshot().queue.items[0]!.status).toBe("failed");
  });
});
