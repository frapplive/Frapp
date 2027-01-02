import { useSyncExternalStore } from "react";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  folderRow,
  resourcesDataFixture,
} from "@repo/hooks/resources-fixtures";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { pickedFiles } from "@repo/hooks/picked-files";
import { UPLOAD_WORDS } from "@repo/hooks/resource-upload";
import {
  RESOURCES_WORDS,
  type ResourcesData,
} from "@repo/hooks/resources-view";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import { Link } from "@repo/ui/web/page-move";

const { toast, clearFailure, mockMint, mockConfirm, mockInvalidate, state } =
  vi.hoisted(() => ({
    toast: vi.fn(),
    clearFailure: vi.fn(),
    mockMint: vi.fn(),
    mockConfirm: vi.fn(),
    mockInvalidate: vi.fn(),
    state: {
      hold: null as string | null,
      typesFailed: false,
      every: {} as object,
      data: {} as object,
      follows: new Set<() => void>(),
    },
  }));

vi.mock("@repo/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/hooks")>();
  return {
    ...actual,
    useRequestDocumentUploadUrls: () => ({ mutateAsync: mockMint }),
    useConfirmDocumentUploads: () => ({ mutateAsync: mockConfirm }),
    useInvalidateDocuments: () => mockInvalidate,
    useFolderNameNow: () => async (id: string) =>
      (state.data as ResourcesData).folderRows?.find((row) => row.id === id)
        ?.name,
    useDocuments: () => state.every,
    useResourcesData: () =>
      useSyncExternalStore(
        (listener) => {
          state.follows.add(listener);
          return () => void state.follows.delete(listener);
        },
        () => state.data,
      ),
    useDocumentTypes: () =>
      state.typesFailed
        ? { data: undefined, isSuccess: false, isError: true }
        : {
            data: [
              { id: "t1", name: "Bylaws", sort_order: 0 },
              { id: "t2", name: "Minutes", sort_order: 1 },
            ],
            isSuccess: true,
          },
  };
});
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
  clearFailure,
}));
vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("@repo/hooks/shell-look", () => ({
  useShellLook: () => ({
    access: { permissions: [], enabledModules: {} },
    places: new Set(),
  }),
}));
vi.mock("@/lib/auth/use-auth-user-id", () => ({ useAuthUserId: () => "u-1" }));
vi.mock("@/lib/supabase/client", () => ({
  createSupabaseBrowserClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "u-1" } } } }),
    },
  }),
}));
vi.mock("@/lib/stores/chapter-store", () => {
  const chapter = { activeChapterId: "chap-1" };
  const useChapterStore = (selector: (s: typeof chapter) => unknown) =>
    selector(chapter);
  useChapterStore.getState = () => chapter;
  return { useChapterStore };
});

const { ImportRecord } = await import("./folder-import");
const { inShell } = await import("@/tests/in-shell");
const { setFolderImport } =
  await import("@/lib/documents/folder-import-session");

function picked(path: string, body = path, type = "application/pdf") {
  const file = new File([body], path.slice(path.lastIndexOf("/") + 1), {
    type,
  });
  Object.defineProperty(file, "webkitRelativePath", { value: path });
  return file;
}

const GOVERNANCE = folderRow("Governance");
const DATA = resourcesDataFixture({
  folders: [GOVERNANCE],
  documents: [],
  viewer: { manages: true, uploads: true },
});

beforeEach(() => {
  state.every = { data: [] };
  state.data = DATA;
});

/** The pane beside Resources, where a link to it opens. */
const draw = () =>
  inShell({
    at: "/documents?panel=import",
    draw: ({ address }) =>
      address === "/documents" ? (
        <>
          <p>The files</p>
          <Link href="/documents?panel=import">Import</Link>
          <Link href="/documents?access=f-1">Permissions</Link>
        </>
      ) : address.includes("access=") ? (
        <p>Who can see it</p>
      ) : (
        <ImportRecord />
      ),
  });
const closed = () =>
  waitFor(() =>
    expect(
      screen.queryByRole("heading", { name: "Import a folder" }),
    ).toBeNull(),
  );

function pick(files: File[]) {
  fireEvent.change(screen.getByTestId("folder-import-folder"), {
    target: { files },
  });
}

/** Import a folder in the new look (#7900 row 6): today's import, as a pane. */
describe("Import a folder", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.hold = null;
    state.typesFailed = false;
    setFolderImport("chap-1", null);
    mockMint.mockImplementation(
      async ({ files }: { files: { filename: string }[] }) => ({
        tickets: files.map((f, i) => ({
          upload_url: `https://put/${i}`,
          storage_path: `chapters/chap-1/documents/${i}/${f.filename}`,
        })),
      }),
    );
    mockConfirm.mockImplementation(
      async ({ documents }: { documents: { storage_path: string }[] }) => ({
        results: documents.map((d) => ({ storage_path: d.storage_path })),
      }),
    );
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true } as Response));
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("starts on the drop, with a folder or files to choose", () => {
    draw();
    expect(
      screen.getByRole("heading", { name: "Drop a folder here" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Choose a folder" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Choose files" }),
    ).toBeInTheDocument();
  });

  it("greys the choice with the plan's reason while a paid write is held", () => {
    state.hold = "Payment past due";
    draw();
    expect(
      screen.getByRole("button", { name: "Choose a folder" }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("groups by folder, lists what's left out, and holds copies back", async () => {
    draw();
    pick([
      picked("Drop/Governance/bylaws.pdf", "a"),
      picked("Drop/Rush/flyer.pdf", "b"),
      picked("Drop/Rush/flyer copy.pdf", "b"),
      picked("Drop/Media/clip.mov", "c", "video/quicktime"),
    ]);
    await waitFor(() =>
      expect(screen.getByText(/2 files to import/)).toBeInTheDocument(),
    );
    expect(screen.getByText(/1 possible copy/)).toBeInTheDocument();
    expect(screen.getByText(/1 left out/)).toBeInTheDocument();
    const governance = screen.getByRole("region", { name: "Governance" });
    expect(
      within(governance).getByLabelText("Title for Drop/Governance/bylaws.pdf"),
    ).toHaveValue("Bylaws");
    const rush = screen.getByRole("region", { name: "Rush" });
    expect(within(rush).getByText(/New folder/)).toBeInTheDocument();
    const copies = screen.getByRole("region", { name: "Possible copies" });
    expect(within(copies).getByRole("checkbox")).not.toBeChecked();
    const leftOut = screen.getByRole("region", { name: "Left out" });
    expect(
      within(leftOut).getByText("Drop/Media/clip.mov"),
    ).toBeInTheDocument();
  });

  /** The chapter's folders are changed beside the import. */
  const changeFolders = (folders: ReturnType<typeof folderRow>[]) =>
    act(() => {
      state.data = resourcesDataFixture({
        folders,
        documents: [],
        viewer: { manages: true, uploads: true },
      });
      state.follows.forEach((listener) => listener());
    });
  const importOne = async () => {
    await userEvent.click(
      screen.getByRole("button", { name: "Import 1 file" }),
    );
    await vi.advanceTimersByTimeAsync(7_000);
    await screen.findByText("Imported 1 of 1 file");
    return mockConfirm.mock.calls[0]![0].documents[0];
  };

  it("follows a folder renamed beside it, and never makes the old one again", async () => {
    draw();
    pick([picked("Drop/Governance/bylaws.pdf", "a")]);
    await screen.findByText(/1 file to import/);
    changeFolders([{ ...GOVERNANCE, name: "House rules" }]);
    const rules = screen.getByRole("region", { name: "House rules" });
    expect(within(rules).queryByText(/New folder/)).toBeNull();
    expect(screen.queryByRole("region", { name: "Governance" })).toBeNull();
    expect(await importOne()).toMatchObject({ folder: "House rules" });
  });

  it("says files go to the top once their folder is deleted, as Upload does", async () => {
    draw();
    pick([picked("Drop/Governance/bylaws.pdf", "a")]);
    await screen.findByText(/1 file to import/);
    changeFolders([]);
    const gone = screen.getByRole("region", { name: "Governance" });
    expect(
      within(gone).getByText(UPLOAD_WORDS.folderGoneTo(null)),
    ).toBeInTheDocument();
    expect(within(gone).queryByText(/New folder/)).toBeNull();
    expect(await importOne()).not.toHaveProperty("folder");
  });

  it("still suggests the starting types when the chapter's list can't be read", async () => {
    state.typesFailed = true;
    draw();
    pick([picked("Drop/Governance/bylaws.pdf", "a")]);
    const type = await screen.findByRole("button", {
      name: /Type for Drop\/Governance\/bylaws\.pdf/,
    });
    expect(type).toHaveTextContent("Bylaws");
  });

  it("imports what's kept with the edits, then Done closes it", async () => {
    draw();
    pick([
      picked("Drop/Governance/bylaws.pdf", "a"),
      picked("Drop/notes.pdf", "b"),
    ]);
    await waitFor(() =>
      expect(screen.getByText(/2 files to import/)).toBeInTheDocument(),
    );
    fireEvent.change(screen.getByLabelText("Title for Drop/notes.pdf"), {
      target: { value: "Spring notes" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Import 2 files" }),
    );
    await vi.advanceTimersByTimeAsync(7_000);
    await waitFor(() =>
      expect(screen.getByText("Imported 2 of 2 files")).toBeInTheDocument(),
    );
    const documents = mockConfirm.mock.calls[0]![0].documents;
    expect(documents).toHaveLength(2);
    expect(documents).toContainEqual(
      expect.objectContaining({
        title: "Bylaws",
        folder: "Governance",
        document_type: "Bylaws",
      }),
    );
    expect(documents).toContainEqual(
      expect.objectContaining({ title: "Spring notes" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    await closed();
    expect(screen.getByText("The files")).toBeInTheDocument();
  });

  it("names a file the server refused, and tries it again", async () => {
    mockConfirm.mockImplementationOnce(
      async ({ documents }: { documents: { storage_path: string }[] }) => ({
        results: documents.map((d) => ({
          storage_path: d.storage_path,
          error: "This chapter already has 50 document types.",
        })),
      }),
    );
    draw();
    pick([picked("Drop/bylaws.pdf")]);
    await waitFor(() =>
      expect(screen.getByText(/1 file to import/)).toBeInTheDocument(),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Import 1 file" }),
    );
    await vi.advanceTimersByTimeAsync(7_000);
    const failed = await screen.findByRole("region", { name: "Didn't import" });
    expect(within(failed).getByText(/50 document types/)).toBeInTheDocument();
    await userEvent.click(
      within(failed).getByRole("button", {
        name: "Try again: Drop/bylaws.pdf",
      }),
    );
    await vi.advanceTimersByTimeAsync(7_000);
    await waitFor(() =>
      expect(screen.getByText("Imported 1 of 1 file")).toBeInTheDocument(),
    );
  });

  /** The clock only ticks every 200ms here, and a press waits on it. */
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const close = () =>
    user.click(screen.getByRole("button", { name: "Close Import a folder" }));
  const answer = async (name: string) =>
    user.click(await screen.findByRole("button", { name }));
  const reopen = () => user.click(screen.getByRole("link", { name: "Import" }));

  it("keeps a review when something else takes its place, until the X has asked", async () => {
    draw();
    pick([picked("Drop/notes.pdf", "b")]);
    await screen.findByText(/1 file to import/);
    expect(hasUnsavedWork()).toBe(true);
    await user.click(screen.getByRole("link", { name: "Permissions" }));
    await closed();
    expect(hasUnsavedWork()).toBe(true);
    await reopen();
    await screen.findByText(/1 file to import/);

    await close();
    await answer("Keep editing");
    expect(screen.getByText(/1 file to import/)).toBeInTheDocument();
    await close();
    await answer("Discard");
    await closed();
    expect(hasUnsavedWork()).toBe(false);
    await reopen();
    expect(await screen.findByText("Drop a folder here")).toBeInTheDocument();
  });

  it("keeps the files that didn't import for trying again, until Done", async () => {
    mockConfirm.mockRejectedValue(new Error("no"));
    draw();
    pick([picked("Drop/bylaws.pdf")]);
    await screen.findByText(/1 file to import/);
    await answer("Import 1 file");
    // Uploading, so leaving loses nothing and the X doesn't ask.
    await close();
    await closed();
    expect(pickedFiles()).toBe(1);
    await vi.advanceTimersByTimeAsync(7_000);
    // Said wherever the member is by now, and sent again from there.
    const refused = expect.objectContaining({
      tone: "error",
      line: "Imported 0 of 1 file",
    });
    await waitFor(() => expect(toast).toHaveBeenLastCalledWith(refused));
    toast.mock.lastCall![0].retry();
    await vi.advanceTimersByTimeAsync(7_000);
    await waitFor(() => expect(toast).toHaveBeenCalledTimes(2));
    expect(toast).toHaveBeenLastCalledWith(refused);
    await reopen();
    expect(await screen.findByText("Didn't import")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Permissions" }));
    await closed();
    await reopen();
    expect(await screen.findByText("Didn't import")).toBeInTheDocument();
    clearFailure.mockClear();
    await answer("Done");
    await closed();
    // The offer to try them again goes with them.
    expect(clearFailure).toHaveBeenCalledWith("folder-import: not imported");
    await reopen();
    expect(await screen.findByText("Drop a folder here")).toBeInTheDocument();
  });
});

it("goes with the chapter or the account, and stops what was on its way", async () => {
  // Answers only when it is stopped, as a slow upload would.
  const fetched = vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise<Response>((_, stop) =>
        init.signal!.addEventListener("abort", () =>
          stop(new DOMException("stopped", "AbortError")),
        ),
      ),
  );
  vi.stubGlobal("fetch", fetched);
  setFolderImport("chap-1", null);
  mockMint.mockResolvedValue({
    tickets: [{ upload_url: "https://put/0", storage_path: "documents/0" }],
  });
  toast.mockClear();
  draw();
  pick([picked("Drop/notes.pdf", "b")]);
  await screen.findByText(/1 file to import/);
  expect(pickedFiles()).toBe(1);
  await userEvent.click(screen.getByRole("button", { name: "Import 1 file" }));
  await waitFor(() => expect(fetched).toHaveBeenCalled());
  await act(async () => dropAllKeptDrafts());
  expect(pickedFiles()).toBe(0);
  expect(hasUnsavedWork()).toBe(false);
  expect(await screen.findByText("Drop a folder here")).toBeInTheDocument();
  expect(toast).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

describe("before every file is here to look for copies in (#7680)", () => {
  it("draws where a folder goes, its buttons grey", () => {
    state.every = { isError: false };
    draw();
    expect(
      screen.getByRole("heading", { name: "Import a folder" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Drop a folder here")).toBeInTheDocument();
    for (const name of ["Choose a folder", "Choose files"]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    }
  });

  it("says they didn't load, with Try again", async () => {
    const refetch = vi.fn();
    state.every = { isError: true, error: { statusCode: 503 }, refetch };
    draw();
    expect(screen.getByText(RESOURCES_WORDS.cantLoadFiles)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalledOnce();
  });
});
