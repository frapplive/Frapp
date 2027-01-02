import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BackworkDraft } from "@repo/hooks";

/**
 * What Upload backwork says in a toast: the files it refused, the uploads
 * still going as the page closes, and how saving, publishing, deleting and
 * checking a draft went. A failure waits to be closed; a success leaves by
 * itself. What the batch says is `session.spec.ts`'s.
 */
const mocks = vi.hoisted(() => ({
  toast: vi.fn(),
  errorToast: vi.fn(),
  update: vi.fn(),
  publish: vi.fn(),
  remove: vi.fn(),
  check: vi.fn(),
  drafts: [] as unknown[],
  queue: {
    add: vi.fn(),
    open: vi.fn(),
    close: vi.fn(),
    pendingUploads: vi.fn(() => 0),
    subscribe: () => () => undefined,
    getSnapshot: vi.fn(),
  },
}));
vi.mock("@repo/ui/web/toast", () => ({
  toast: mocks.toast,
  errorToast: mocks.errorToast,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useBackworkDrafts: () => ({ data: mocks.drafts }),
  useUpdateBackworkDrafts: () => ({ mutateAsync: mocks.update }),
  usePublishBackworkDrafts: () => ({ mutateAsync: mocks.publish }),
  useDeleteBackworkDraft: () => ({ mutateAsync: mocks.remove }),
  useCheckBackworkDraft: () => ({ mutateAsync: mocks.check }),
  useRequestBackworkUploadUrl: () => ({ mutateAsync: vi.fn() }),
  useConfirmBackworkUpload: () => ({ mutateAsync: vi.fn() }),
  useFetchBackworkDraftFileUrl: () => fetchFileUrl,
}));
const fetchFileUrl = vi.hoisted(() => async () => "https://files.test/a.pdf");
vi.mock("./use-draft-autofill", () => ({ useDraftAutofill: () => ({}) }));
vi.mock("./use-suggested-boxes", () => ({ useSuggestedBoxes: () => null }));
vi.mock("./session", () => ({
  getBulkSession: () => ({
    queue: mocks.queue,
    bind: vi.fn(),
    setOnScreen: vi.fn(),
    ended: () => false,
  }),
}));
vi.mock("./pdf", () => ({
  loadPdf: async () => ({ numPages: 1 }),
  destroyPdf: async () => undefined,
}));

import { useBulkWorkspace } from "./use-bulk-workspace";
import { useCheckPages } from "./use-check-pages";
import { useDraftsReview } from "./use-drafts-review";

const snapshot = { items: [], currentId: null };
const draft = (id: string) =>
  ({ id, draft_fields: { title: id } }) as unknown as BackworkDraft;
const file = (name: string) => new File(["x"], name);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.queue.getSnapshot.mockReturnValue(snapshot);
  mocks.queue.pendingUploads.mockReturnValue(0);
});

const failed = () => mocks.errorToast.mock.calls.map(([said]) => said.line);
const done = () => mocks.toast.mock.calls.map(([said]) => said.line);

describe("adding files", () => {
  const workspace = () =>
    renderHook(() =>
      useBulkWorkspace({
        userId: "u1",
        chapterId: "c1",
        allowed: true,
        course: null,
      }),
    );

  it("waits to be read when some were refused, and counts one as one", () => {
    const { result } = workspace();
    act(() =>
      result.current.addCollected({
        files: [file("a.pdf"), file("scan")],
        skipped: 0,
      }),
    );
    expect(failed()).toEqual([
      "Added 1 PDF. 1 PDF without a .pdf name skipped. Rename and add again.",
    ]);
    expect(done()).toEqual([]);
  });

  it("waits to be read when there was nothing to add", () => {
    const { result } = workspace();
    act(() => result.current.addCollected({ files: [], skipped: 0 }));
    expect(failed()).toEqual([
      "No PDFs added. There were no files in what you dropped.",
    ]);
  });

  it("says nothing when every file went in", () => {
    const { result } = workspace();
    act(() =>
      result.current.addCollected({ files: [file("a.pdf")], skipped: 0 }),
    );
    expect(mocks.queue.add).toHaveBeenCalledOnce();
    expect([...failed(), ...done()]).toEqual([]);
  });

  it("says what is still uploading as the page closes", () => {
    const { unmount } = workspace();
    mocks.queue.pendingUploads.mockReturnValue(2);
    unmount();
    expect(done()).toEqual([
      "Finishing 2 uploads. They keep uploading while this tab is open. Come back to Upload backwork to check on them.",
    ]);
  });
});

describe("reviewing drafts", () => {
  beforeEach(() => {
    mocks.drafts = [draft("d1"), draft("d2")];
  });
  const review = () => renderHook(() => useDraftsReview(true)).result;

  it("says a change that didn't save, and gives the cell back", async () => {
    mocks.update.mockRejectedValue(new Error("no"));
    const result = review();
    let saved: boolean | undefined;
    await act(async () => {
      saved = await result.current.save(["d1"], { title: "Midterm" });
    });
    expect(saved).toBe(false);
    expect(failed()).toEqual(["Couldn't save that change. Nothing changed."]);
  });

  it("leaves by itself when any were published, and says what stayed", async () => {
    mocks.publish.mockResolvedValue({
      published: ["d1"],
      failed: [{ id: "d2", message: "Pick a copy type." }],
    });
    const result = review();
    await act(() => result.current.publishIds(["d1", "d2"]));
    expect(done()).toEqual([
      "Published 1 file to Backwork. 1 stayed a draft. The reason is on each row.",
    ]);
    expect(failed()).toEqual([]);
  });

  it("waits to be read when none were published", async () => {
    mocks.publish.mockRejectedValue(new Error("no"));
    const result = review();
    await act(() => result.current.publishIds(["d1", "d2"]));
    expect(failed()).toEqual([
      "Nothing was published. 2 stayed drafts. The reason is on each row.",
    ]);
    expect(done()).toEqual([]);
  });

  it("says a draft that wasn't deleted", async () => {
    mocks.remove.mockRejectedValue(new Error("no"));
    const result = review();
    await act(() => result.current.deleteDraft(draft("d1")));
    expect(failed()).toEqual(["Couldn't delete d1. Nothing changed."]);
  });
});

describe("checking a draft's pages", () => {
  it("says a check that didn't save, and stays open", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(new Uint8Array([1]))),
    );
    mocks.check.mockRejectedValue(new Error("no"));
    const onDone = vi.fn();
    const held = draft("d1");
    const { result } = renderHook(() =>
      useCheckPages({
        draft: held,
        saving: false,
        onSaving: () => undefined,
        onDone,
      }),
    );
    await waitFor(() => expect(result.current.loaded.status).toBe("ready"));
    await act(() => result.current.looksRight());
    expect(failed()).toEqual(["Couldn't save the check. Nothing changed."]);
    expect(onDone).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
